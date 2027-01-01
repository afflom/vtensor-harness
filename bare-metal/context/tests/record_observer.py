"""Qualify a physical observer, retaining original failure evidence outside public receipts."""
from contextlib import contextmanager
from pathlib import Path
import gzip
import json
import os
import shutil
import sys
import tempfile
import traceback

from indirect import PROFILE, base, collect, replay


@contextmanager
def diagnostic(root):
    with tempfile.TemporaryDirectory() as scratch:
        work=Path(scratch)
        try:
            yield work
        except BaseException:
            root.mkdir(mode=0o700,parents=True,exist_ok=True)
            directory=Path(tempfile.mkdtemp(prefix='observer.',dir=root))
            print('Observer diagnostic in',directory,file=sys.stderr)
            (directory/'failure.txt').write_text(traceback.format_exc())
            # Do not archive guest state, model operands, commands, or symlinks.
            for run in work.iterdir():
                if run.is_symlink() or not run.is_dir():
                    continue
                for name in ('profile','sites'):
                    path=run/name
                    if not path.is_symlink() and path.is_file():
                        with path.open('rb') as src,gzip.open(directory/(run.name+'.'+name+'.gz'),'xb') as dest:
                            shutil.copyfileobj(src,dest)
            raise


def record(folder,candidate):
    with diagnostic(base/'.local/qualification') as tmp:
        report=collect(folder,candidate,tmp)
        replay(folder,report,PROFILE,live=True)
        # Publish only a successfully replayed relation. The temporary link
        # lives on the same filesystem and never replaces an existing trial.
        with tempfile.TemporaryDirectory(dir=folder) as stage:
            path=Path(stage)/'indirect.json'
            path.write_text(json.dumps(report,separators=(',',':'))+'\n')
            os.link(path,folder/path.name)


if __name__=='__main__':
    folder,candidate=map(Path,sys.argv[1:])
    record(folder.resolve(),candidate.resolve())
