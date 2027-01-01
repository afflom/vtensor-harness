"""Isolated kernel replay shared by generated numerical and instruction families."""
from pathlib import Path
import os,shutil,subprocess,tempfile
from families import require

HERE=Path(__file__).resolve().parent

def check_kernel(source,expected,*,trace_lemmas=()):
    # Run in an isolated directory. Fail on warnings, unrecognised
    # assumptions, native evaluation axioms, an incomplete proof or a solver
    # admitting a term that the kernel did not check.
    toolchain=(HERE.parent/'lean-toolchain').read_text().strip()
    release=toolchain.removeprefix('leanprover/lean4:')
    installed=Path(os.environ.get('ELAN_HOME',Path.home()/'.elan'))/'toolchains'/toolchain.replace('/', '--').replace(':','---')/'bin/lean'
    lean=str(installed) if installed.is_file() else shutil.which('lean')
    require(lean, 'Lean '+release+' is required for verification')
    env={**os.environ,'ELAN_TOOLCHAIN':toolchain}
    for name in ('LEAN_PATH','LEAN_SRC_PATH','LEAN_SYSROOT'):env.pop(name,None)
    with tempfile.TemporaryDirectory() as tmp:
        version=subprocess.check_output([lean,'--version'],cwd=tmp,env=env,text=True).strip()
        require(version.startswith('Lean (version '+release[1:]+','),'unexpected Lean version')
        proof=Path(tmp)/'Proof.lean'
        proof.write_text(source)
        result=subprocess.run([lean,'-DwarningAsError=true',proof.name],
            cwd=tmp,env=env,capture_output=True,text=True)
        require(result.returncode==0,('Lean rejected the submitted proof',result.stdout,result.stderr))
        output=result.stdout.strip().splitlines()
        if trace_lemmas:
            # Only the bit-vector trace constructors use extensionality for
            # sign extension and quotient soundness for shift operations.
            expected=list(expected)
            for name in trace_lemmas:
                forms=[f"'{name}' does not depend on any axioms",
                       f"'{name}' depends on axioms: [propext]",
                       f"'{name}' depends on axioms: [propext, Quot.sound]"]
                found,=[form for form in forms if form in output]
                expected.append(found)
        require(result.stdout.split()==' '.join(expected).split(),('unrecognised theorem or assumption',output))
    return toolchain
