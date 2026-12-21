"""Independent NumPy calculations for the bundled simulated captures."""
import io
import json
import subprocess
from pathlib import Path

import numpy as np

root = Path(__file__).resolve().parents[1]


def cli(command, case='gradient'):
    return subprocess.check_output(['node', 'cli.mjs', command, f'examples/{case}.json'],
                                   cwd=root, text=True)


def read_table(text):
    return np.loadtxt(io.StringIO(text), skiprows=1, delimiter=',', ndmin=2)


def compare_intervals(case):
    # Reconstruct both bounds of each leaf from its fixed decision word.
    # There is no recursion, search or comparison against an ADC output.
    adc = json.loads(cli('summary', case))['adc']
    labels = np.arange(adc['size'])
    lo = np.zeros(adc['size'])
    hi = np.full_like(lo, adc['size'])
    accepted = np.zeros_like(lo)
    previous = np.zeros_like(lo)
    for index, weight in enumerate(adc['weights']):
        bit = adc['bits'] - 1 - index
        take = (labels >> bit) & 1
        previous = previous * adc['memory'] + (accepted + weight) * (1-adc['memory'])
        threshold = previous + adc['offset']
        lo = np.where(take, np.maximum(lo, threshold), lo)
        hi = np.where(take, hi, np.minimum(hi, threshold))
        accepted += weight*take
    widths = np.maximum(hi-lo, 0)
    data = read_table(cli('static-csv', case))
    error = float(np.max(np.abs(widths-(data[:, 2]-data[:, 1]))))
    assert error < 1e-10
    assert abs(widths.sum()-adc['size']) < 1e-9
    return dict(codes=len(widths), missing=int(np.sum(widths == 0)), maxWidthError=error)


def regression():
    pairs = read_table(cli('pairs-csv'))
    codes = pairs[:, 0].astype(int)
    x = np.column_stack([np.ones(len(codes))] + [2*((codes >> k) & 1)-1 for k in reversed(range(10))])
    y = pairs[:, 1] - codes - .5
    # Augmented least squares via SVD, independent of the JS normal equations.
    weights = np.linalg.lstsq(np.vstack([x, np.eye(11)]), np.r_[y, np.zeros(11)], rcond=None)[0]
    js = json.loads(cli('calibrate'))['coefficients']
    error = float(max(abs(weights-js)))
    assert error < 1e-10
    return error


def spectrum():
    samples = read_table(cli('codes-csv'))[:, 0]
    fft = np.fft.rfft(samples - np.mean(samples))
    power = abs(fft)**2
    power[1:-1] *= 2
    measured = json.loads(cli('fft'))['raw']
    signal = power[173]
    power[[0, 173]] = 0
    sinad = float(10*np.log10(signal/power.sum()))
    sfdr = float(10*np.log10(signal/power.max()))
    harmonic = power[173*np.arange(2, 6)].sum()
    thd = float(10*np.log10(harmonic/signal))
    snr = float(10*np.log10(signal/(power.sum()-harmonic)))
    results = dict(sinadDb=sinad, sfdrDb=sfdr, thdDb=thd, snrDb=snr)
    peak = max(abs(measured[key]-value) for key,value in results.items())
    assert peak < 1e-8
    return dict(**results, maxErrorDb=peak)


if __name__ == '__main__':
    runs = {case: compare_intervals(case) for case in ('gradient','ideal','curve','woven','slow')}
    report = dict(numpy=np.__version__, intervals=runs, regressionMaxError=regression(), fft=spectrum())
    print(json.dumps(report, indent=2, allow_nan=False))
