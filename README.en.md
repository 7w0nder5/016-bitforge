# BitForge · 016

**Can an ADC with six missing codes still measure 9.93 effective bits?** In the default simulation, fitting a correction to 2,048 known input/code pairs raises SINAD from 51.66 to 61.57 dB on the same 4,096-sample sine capture. ENOB rises from 8.29 to 9.93 bits. Codes 255, 508–511 and 767 still have zero width.

[Launch the lab](https://7w0nder5.github.io/016-bitforge/) · [Calibration](https://7w0nder5.github.io/016-bitforge/#fit) · [Offline release](https://github.com/7w0nder5/016-bitforge/releases/latest) · [中文](README.md)

[![Charge array and successive approximation](docs/english.png)](https://7w0nder5.github.io/016-bitforge/)

Select **EN** to switch language. Open `docs/index.html` directly or unzip the release and open `BitForge.html`. The browser and CLI share a dependency-free JavaScript core. All bundled data are simulated. Files stay on the local machine.

## Try three comparisons

- [Placement](https://7w0nder5.github.io/016-bitforge/#gradient) changes connections while preserving the same capacitor at each physical site. Click a cell or use the arrow keys to inspect the bank and trial threshold.
- [Empty bins](https://7w0nder5.github.io/016-bitforge/#sparse) shows 18 empty bins in 4,096 random draws from an ideal 10-bit ADC. Compare with the exact interval widths.
- [Matched study](https://7w0nder5.github.io/016-bitforge/#study) pairs 4,096 synthetic dies across placements. With a 0.6% quadratic term, 83 mirrored and 3,894 interleaved arrays pass the 0.75 LSB absolute DNL and INL limits. A two-bank trim search changes those counts to 4,092 and 4,095.

## Capture formats

Set resolution before importing UTF-8 CSV. Use exactly one header from the table. Editing the project clears external captures except when switching FFT windows.

| Header | Interpretation |
| --- | --- |
| `code,count` | Every code in ascending order. Uniform full span or independent random-phase sine. Match the actual center and peak-to-peak span first. |
| `code,inputLsb` | Reference input in ideal LSB. First half trains a bit correction and the second half tests it. Both require full column rank and 80% span coverage. |
| `code` | One unsigned sample per row, in acquisition order. Set the FFT length, sample rate and cycles per record. An imported record uses no simulated calibration. |

The floating-point reconstruction table can decrease between adjacent codes. Check reversals and saturation before using the unsigned ROM with six fractional bits. The included synchronous [Verilog controller](rtl/sar_control.v) expects a held sample and one settled comparison per clock.

## Reproduce

Use Node.js 22 or newer from the repository root. The last two commands launch a new seven-hour run and verify it. The output directory must be new.

```sh
node tools/examples.mjs
node tools/build.mjs
node --test
node cli.mjs fft examples/gradient.json
node cli.mjs fit examples/gradient.json examples/pairs.csv
node cli.mjs rom examples/gradient.json > centers.mem
node tools/study.mjs
node validation/check.mjs validation/seven-hours
node validation/endurance.mjs --seconds 25205 run-016
node validation/check.mjs run-016
```

See [validation](docs/validation.md) for the NumPy cross-check, Yosys bounded checks, Edge browser tests and packaging. The model omits transistor-level noise, extracted routing, reference dynamics and process characterization. Simulated pass fractions apply to the stated assumptions only.
