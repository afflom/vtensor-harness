"""Read the same board contract in the source checkout and the zip application."""
import hashlib
import json
from pathlib import Path
import zipimport

def resources():
    if isinstance(__loader__, zipimport.zipimporter):
        return (__loader__.get_data('board.json'), __loader__.get_data('provider.json'))
    here = Path(__file__).resolve().parent
    return (here.joinpath('board.json').read_bytes(),
            here.parent.joinpath('checks/provider.json').read_bytes())

def profile():
    raw, pins = resources()
    pins = json.loads(pins)
    admission = json.loads(raw)['admission']
    if (hashlib.sha256(raw).hexdigest() != pins['platformRecord']
            or admission['modelKappa'] != pins['platform']
            or not admission['complete'] or not admission['semanticValid']):
        raise ValueError('unbound board contract')
    return admission['prismModel']['facets']['desiredState']['execution']

PROFILE = profile()
RAM = PROFILE['memory']['ram']
BANK = PROFILE['memory']['bank']
