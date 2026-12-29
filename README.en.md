# BitForge · SAR ADC design and calibration · 016

**Can an ADC with six missing codes still measure 9.93 effective bits?** In the default simulation, fitting a correction to 2,048 known input/code pairs raises SINAD from 51.66 to 61.57 dB on the same 4,096-sample sine capture. ENOB rises from 8.29 to 9.93 bits. Codes 255, 508–511 and 767 still have zero width.

[Launch the lab](https://7w0nder5.github.io/016-bitforge/?lang=en) · [Calibration](https://7w0nder5.github.io/016-bitforge/?lang=en#fit) · [Offline release](https://github.com/7w0nder5/016-bitforge/releases/latest) · [中文](README.md)

[![Charge array and successive approximation](docs/english.png)](https://7w0nder5.github.io/016-bitforge/?lang=en)

**[Where did 593 empty bins go?](https://7w0nder5.github.io/016-bitforge/?lang=en#ideal/phases)** Take 32,768 samples of an overdriven sine on an ideal 10-bit SAR, starting at 0°. At 1,376 cycles each of 1,024 phases repeats 32 times. Misapplying an independent-draw test would flag all 593 empty bins. At 1,377 cycles every code appears. The [mismatched array](https://7w0nder5.github.io/016-bitforge/?lang=en#gradient/phases) still has six empty bins. Try `node cli.mjs phases examples/ideal.json 32768 1376 0.1` to shift the trigger by 0.1° without changing either clock. Only 244 bins are now empty in the first row.

The coherent test uses the project's sine center and span, with no jitter or comparator noise. For each code it projects the rising and falling sine intervals onto one phase-grid cell and counts their overlap once. The predicted average of 373.479 missed positive-width bins assumes one uniformly random start for the entire 1,376-cycle record. The [regression test](tests/phases.test.mjs) checks the calculation against chronological SAR trials and a separate sweep over 8,192 starting phases. Coprime cycles alone do not guarantee coverage for narrow bins.

**[What if the tone must stay fixed?](https://7w0nder5.github.io/016-bitforge/?lang=en#ideal/phases)** Run `node cli.mjs triggers examples/ideal.json 32768 1376 0 4`. The three schedules each use 131,072 samples. Repeating the 0° record four times still misses 593 reachable codes. Four independent starts miss an expected 41.135 codes, although the shipped seed happens to miss none. Stepping the start by 0.087890625° per capture covers every code at any common starting phase.

With P distinct phases per record and R equally spaced starts, the combined grid has PR phases. In units of one fine cell, each sine crossing spans w cells and the two starts divide the cell into gaps d and 1−d. If each trigger can drift by e cells, coverage holds when `w − 2e > max(d, 1−d)` for every positive-width bin. The tool checks R from 1 to 32 and reports the first positive margin. The bound is sufficient and assumes stable clocks, a noiseless DAC reset at each sample, and fixed sine amplitude and center.

At 1 MHz sampling, the ideal four-record plan adds about 5.814 ns of delay per record. Keep each absolute phase error below 0.7321 ns. For [the gradient array](https://7w0nder5.github.io/016-bitforge/?lang=en#gradient/phases), change the project to `examples/gradient.json`. Four records miss code 575 at 0°. Five records leave only six zero-width bins. The [tests](tests/phases.test.mjs) replay all 32 error-sign combinations just inside the five-record bound and recover a miss at code 507 just above it. These are simulated timing requirements. No instrument timing was measured.

**[Why do both frequency corners pass while 122 codes disappear in between?](https://7w0nder5.github.io/016-bitforge/?lang=en#ideal/phases)** Run `node cli.mjs clocks examples/ideal.json 32768 1376 0 4 0.2 0.1`. The last two arguments bound the constant tone-to-sample frequency ratio error in ppm and the start error of each record in ns. At 0° with no added start error, free-running records cover every code at −0.2 and +0.2 ppm. At approximately −0.177428 ppm, the accumulated drift cancels the programmed delay exactly. All four starts coincide and 122 reachable bins are missed.

Rephasing restores the same reference before each programmed delay. Under the stated bounds, four records then guarantee coverage for any common starting phase. Each record's first 1,024 samples visit all nominal phases. Half the drift range across these samples, plus the worst start error, must fit inside the phase margin. With 1 ppm and 0.25 ns, the first plan meeting this sufficient condition has five records. The [chronological tests](tests/phases.test.mjs) evaluate actual sample times in seconds. The bound assumes a constant ratio error, stable signal amplitude and a reset-per-sample converter. It excludes phase noise during a record.

**[iCEBreaker correction core](fpga/README.md)** · Every one of the 1,024 input codes agrees at the UART pin in RTL and synthesized functional simulation. The revised adder raises the routed estimate from 9.21 to 17.99 MHz at a 12 MHz target. Bitstream built, physical board untested.

**[Which codes matter?](docs/carry.md)** · Four B9 points account for 54.69% of the held-out reduction in squared error on published Pico data. Removing those points still leaves a drop from 0.24629 to 0.03893 LSB RMS on the remaining codes. Run `node cli.mjs pico-ablation`. See [measurement sources](docs/measurement-evidence.md).

**[Fixed-point predictor](rtl/carry_predictor.sv)** · Fit and select entries on training quarters alone. With eight fractional bits, 2, 8 and 12 slots give 0.16576, 0.05155 and 0.04333 LSB RMS error on 4,092 held-out codes. Use `node cli.mjs pico-budget` for the trade-off and `python -B validation/carry_budget.py` for exhaustive RTL comparison. The 12-bit DNL predictor is separate from the 10-bit ADC correction demo.

**[Reproduce the simulation](tests/static-vs-dynamic.test.mjs)** · `node --test tests/static-vs-dynamic.test.mjs`

Compare unseen sine-wave codes with zero-width intervals in the static transfer curve. The check also reports ENOB before and after calibration.

Select **EN** to switch language. Open `docs/index.html` directly or unzip the release and open `BitForge.html`. The browser and CLI share a dependency-free JavaScript core. Project examples are simulated. Carry analysis also includes grouped moments from a [published Pico DNL plot](https://pico-adc.markomo.me/INL-DNL/). Imported records stay on the local machine.

In the [web app](https://7w0nder5.github.io/016-bitforge/?lang=en), press `/` or select the search icon. Search in English or Chinese, then use the arrow keys and `Enter`. Switching views keeps your data. Built-in examples open in a separate tab.

## Trace a single conversion

Run `node cli.mjs trace examples/gradient.json 510.3`. The input is below the ideal midpoint of 512 LSB but exceeds the actual first threshold of about 509.8 LSB. Walk through the bit decisions and compare the control sequence with the RTL.

[Array](examples/gradient.json) · [SAR model](src/sar.mjs) · [Controller](rtl/sar_control.v) · [Cycle checks](docs/rtl.md)

## Try three comparisons

- [Placement](https://7w0nder5.github.io/016-bitforge/?lang=en#gradient) changes connections while preserving the same capacitor at each physical site. Click a cell or use the arrow keys to inspect the bank and trial threshold.
- [Empty bins](https://7w0nder5.github.io/016-bitforge/?lang=en#sparse) shows 18 empty bins in 4,096 random draws from an ideal 10-bit ADC. Compare with the exact interval widths.
- [Matched study](https://7w0nder5.github.io/016-bitforge/?lang=en#study) pairs 4,096 synthetic dies across placements. With a 0.6% quadratic term, 83 mirrored and 3,894 interleaved arrays pass the 0.75 LSB absolute DNL and INL limits. A two-bank trim search changes those counts to 4,092 and 4,095.

## Explore the circuit and test strategy

- [RC transients](https://7w0nder5.github.io/016-bitforge/?lang=en#rc) replace scalar settling with a coupled floating top plate and individual bottom switches. At 500 ps per decision, the default example has 24 missing codes versus six at equilibrium. [SciPy verification](validation/rc.json) uses a full nodal matrix exponential and integrates source currents.
- [Placement](https://7w0nder5.github.io/016-bitforge/?lang=en#layout) compares three baseline masks with six rotational designs. In the mixed gradient field, 61,821 of 65,536 arrays pass at λ = 0.1 versus 28,998 interleaved. Under random mismatch alone, interleaving passes 127 more. Cross-bank neighbor counts describe dispersion only.
- [Budget](https://7w0nder5.github.io/016-bitforge/?lang=en#budget) separates source resolution from the number of trim settings fully measured. [Retest](https://7w0nder5.github.io/016-bitforge/?lang=en#retest) locks the selected trim and compares targeted readings with independent complete rescans. In the original mirrored cohort, 46,020 extra readings resolve 1,957 cases. Complete rescans resolve 1,992 using 53,286,024 extra readings.
- [Bias](https://7w0nder5.github.io/016-bitforge/?lang=en#bias) replays the same 14,331 readings under different error assumptions. Declaring 1/64 LSB while applying a fixed 1/8 LSB bias falsely passes a device with a 0.78374 LSB peak. Restoring the bound leaves the decision open.
- [Carry analysis](https://7w0nder5.github.io/016-bitforge/?lang=en#carry) holds out one quarter of the code range at a time. Across 4,092 testable points on the published DNL plot, a carry-group predictor gives 0.04332 LSB RMS error compared with 0.36371 for a zero predictor. This measures within-record prediction only.
- [RTL](https://7w0nder5.github.io/016-bitforge/?lang=en#fixed) compares a 16,384-bit ROM with 264 bits of signed coefficients. Nine of 1,024 output words differ due to quantization. The captured Icarus trace is fixed, while the coefficient report follows the current model. [Co-simulation](validation/cosim.json) covers 40,440 conversions.

## Capture formats

Set resolution before importing UTF-8 CSV. Use exactly one header from the table. Editing the project clears external captures except when switching FFT windows.

| Header | Interpretation |
| --- | --- |
| `code,count` | Every code in ascending order. Uniform full span or independent random-phase sine. Match the actual center and peak-to-peak span first. |
| `code,inputLsb` | Reference input in ideal LSB. First half trains a bit correction and the second half tests it. Both require full column rank and 80% span coverage. |
| `code,inputLsb` in Verify | All readings must come from one stable monotone device at a single trim. Set an absolute source error bound before importing. A CSV alone cannot verify provenance. |
| `code` | One unsigned sample per row, in acquisition order. Set the FFT length, sample rate and cycles per record. An imported record uses no simulated calibration. |

The floating-point reconstruction table can decrease between adjacent codes. Check reversals and saturation before using the unsigned ROM with six fractional bits. The included synchronous [Verilog controller](rtl/sar_control.v) expects a held sample and one settled comparison per clock.

## Reproduce

The static solver and conversion kernel completed a continuous [25,205-second run](validation/seven-hours/summary.json). All 420 minute records passed validation. Across 69,725,184 simulated arrays and 57,074,322,456 code intervals, 42,424,738,094 code-center checks yielded zero integer disagreements. Transient, spectral, RTL and browser checks ran separately.

Use Node.js 22 or newer from the repository root. The last two commands launch a new seven-hour run and verify it. The output directory must be new.

```sh
node tools/study.mjs
node tools/campaign.mjs
node tools/layout-data.mjs validation/layout/plans.json validation/layout/report.json
node validation/audit.mjs
node tools/examples.mjs
node tools/build.mjs
node --test
node cli.mjs fft examples/gradient.json
node cli.mjs fit examples/gradient.json examples/pairs.csv
node cli.mjs rom examples/gradient.json > centers.mem
node cli.mjs probe-csv examples/recover.json > coarse.csv
node cli.mjs plan-csv examples/recover.json coarse.csv > plan.csv
node cli.mjs merge-csv examples/recover.json coarse.csv examples/answers.csv > combined.csv
node cli.mjs probe examples/recover.json combined.csv
node validation/check.mjs validation/seven-hours
node validation/endurance.mjs --seconds 25205 run-016
node validation/check.mjs run-016
```

See [validation](docs/validation.md) for the NumPy cross-check, Yosys bounded checks, Edge browser tests and packaging. The model omits transistor-level noise, extracted routing, reference dynamics and process characterization. Simulated pass fractions apply to the stated assumptions only.


---

[Project index](https://github.com/7w0nder5)　·　[CI runs](https://github.com/7w0nder5/016-bitforge/actions)
