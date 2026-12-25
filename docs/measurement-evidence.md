# Measurement evidence / 测量证据

## English

BitForge separates hardware measurements, public hardware measurements and simulations. A plot, a simulation record or a theoretical value is not relabelled as a local measurement. No board, instrument, serial port or JTAG interface was accessed while preparing this note.

### Public-data search (checked 2026-12-25)

The search covered official vendor material, Zenodo, Mendeley Data, Figshare, paper supplements and public source repositories. The following sources were examined:

| Source | Evidence and authorization | Decision |
| --- | --- | --- |
| [Boris Murmann ADC Performance Survey](https://github.com/bmurmann/ADC-survey), ISSCC 2010 row `ID=21.2` | The repository applies BSD-3-Clause to the survey. The pinned workbook SHA-256 is `e0a9ed06a7566110957c7ad8a845d3fd29300ccafc26fb004ac62b5c6a2a3bdf`; the pinned license SHA-256 is `035620273bda64daf762d1f524f8d69e517877fcb986ee4f308b2c5f3b8bb83c`. The exact `ARCHITECTURE` field is `SAR`; the title states 12 bits, and the abstract says the prototype measured 71.1 dB peak SNDR. | Included as a public specification comparison, not as raw samples or a BitForge measurement. `tools/adc-survey.py` fetches or reads the two files, verifies both hashes, selects exact `YEAR=2010` and `ID=21.2`, and rejects changed fields. |
| [Mark Omo, Raspberry Pi Pico ADC INL/DNL](https://pico-adc.markomo.me/INL-DNL/) | A real RP2040 measurement: 12 bits, Rigol DG4000 1 kHz sine, 500 ksample/s and 10 million samples. The repository pins the page SHA-256 as `f45dda576e827af1215f90dd442294fd225cb9d01d9823f658dca2adc64ac935`. No explicit data-reuse license was found on the article or linked pages. | Retained only as the repository's existing attributed second-order plot analysis. It is not a redistributable raw-data source and is not described as a BitForge measurement. |
| [Vibration Data IUT Douala](https://data.mendeley.com/datasets/ktmnx5r2th/1), DOI `10.17632/ktmnx5r2th.1` | CC BY 4.0; Arduino Uno 10-bit ADC, 5 ksample/s, about 1.6 million vibration samples. Gaussian noise was added to the supplied signals. | Excluded from model comparison. The physical input waveform at the ADC pin, reference voltage, code-density stimulus and per-sample pre-noise codes are not supplied, so an equal-condition SAR transfer comparison cannot be reproduced. |
| [Spatial RF power measurement](https://data.mendeley.com/datasets/vxt5shd74g/1), DOI `10.17632/vxt5shd74g.1` | CC BY 4.0; raw Arduino Nano ADC readings from AD8318/AD8307 RF detector boards. | Excluded. Antenna, RF detector and environmental responses dominate the record; the applied ADC-pin input and converter timing needed by the BitForge model are not recorded. |
| [Pork adulteration E-nose](https://data.mendeley.com/datasets/jm8c2vn28s/2), DOI `10.17632/jm8c2vn28s.2` | CC BY 4.0 metadata describes raw ESP32 ADC values, but the repository page reports that files are unavailable. Acquisition is one reading per minute after sensor warm-up, not a characterized ADC transfer stimulus. | Excluded because the stated files cannot be fetched and the conditions do not define an ADC transfer test. |
| Analog Devices *Automating ADC Data Collection* and DCEP documentation | Vendor procedures explain capture/export workflows but do not provide a licensed raw measurement run with the required input and converter conditions. | Method reference only; no data imported. |

No public dataset found in this search simultaneously had explicit reuse authorization, downloadable raw converter observations, and enough input/reference/timing metadata for a same-condition run of the current model. Consequently, this repository does not publish a measured-versus-simulated error number from those sources. Adding a number would combine unlike experiments.

The licensed survey does permit a narrower, specification-level check. For the exact 12-bit SAR row, the standard ideal full-scale sine reference is `6.02 × 12 + 1.76 = 74.0 dB`. Against the abstract's measured 71.1 dB peak SNDR, the shortfall is 2.9 dB; the derived ENOB is 11.518272 bits, 0.481728 bits below the nominal resolution. This is not model error: the reference is ideal SNR while the publication reports SNDR, and the abstract does not state the input frequency for the 71.1 dB peak. The same survey row separately records 67.09 dB at 22.5 MHz and a 45 MHz sample rate; the tool does not assign that frequency to the peak.

```sh
python tools/adc-survey.py
python tools/adc-survey.py ADCsurvey_latest.xlsx LICENSE
```

The first command downloads the public files and verifies them; the second replays offline. Neither command saves the source workbook in this repository.

### Offline comparison contract

`relativeRmse` is RMSE divided by measured DNL RMS. This dimensionless ratio can grow large near zero. 相对 RMSE 是无量纲比值，实测 RMS 接近零时该比值会放大。

`src/evidence.mjs` validates `bitforge.evidence.v1` records. Hardware records require an allowed explicit license, an HTTPS authorization page, a lowercase SHA-256 digest and an access date. Both records must match exactly on subject, quantity, unit, bit width, sample rate, stimulus, stimulus frequency and sample count. Values are paired by exact code; missing, duplicate or extra codes fail instead of being dropped.

```sh
node tools/compare-evidence.mjs measured.json simulated.json
node --test tests/evidence.test.mjs
```

The report uses `simulated - measured` and returns mean error, mean absolute error, RMSE, maximum absolute error and RMSE divided by measured RMS. The last value is `null` when measured RMS is zero. A future board run must preserve the raw capture, acquisition settings, source hash and authorization record before this tool can produce a defensible comparison.

## 中文

BitForge 将硬件测量、公开硬件测量和仿真分开记录。图表、仿真记录和理论值不会改名为本地实测。本说明编写过程中没有访问开发板、仪器、串口或 JTAG。

### 公开数据检索（核验日期：2026-12-25）

检索范围包括厂商资料、Zenodo、Mendeley Data、Figshare、论文附件和公开源码仓库。上表逐项记录了授权、实验条件和排除理由。Murmann ADC Performance Survey 使用 BSD-3-Clause 授权；工具按精确字段筛选 ISSCC 2010、`ID=21.2`、`ARCHITECTURE=SAR` 的记录，并同时校验工作簿和许可摘要。该记录的标题明确为 12 位，摘要明确报告原型实测峰值 SNDR 71.1 dB。以满幅正弦理想量化 SNR `6.02 × 12 + 1.76 = 74.0 dB` 对照，差值为 2.9 dB；换算 ENOB 为 11.518272 位，比标称位数低 0.481728 位。这只是公开规格与理想量化上界的对照，不是 BitForge 上板实测，也不是模型误差；理想基准是 SNR，而公开值是包含失真的 SNDR，且摘要没有给出 71.1 dB 峰值对应的输入频率。

现有 Mark Omo 曲线来自真实 RP2040 测量，但网页未找到明确的数据复用许可，因此仓库只保留已有的署名图表二次分析，不再分发原始页面，也不把它称为 BitForge 实测。其余开放数据虽然具有 CC BY 4.0 授权，但缺少 ADC 引脚输入、参考电压、码密度激励或原始文件，无法和当前 SAR 模型在相同条件下比较。

本次检索没有找到同时满足以下条件的数据：明确复用授权、可下载的原始转换器观测值、足以复现同条件模型运行的输入/参考/时序信息。因此仓库不发布来自这些来源的“实测对仿真”误差数字；把不同实验拼在一起会产生不可复核的结论。

### 离线比较约束

`src/evidence.mjs` 校验 `bitforge.evidence.v1`。硬件记录必须包含受支持的明确许可、HTTPS 授权页面、64 位小写十六进制 SHA-256 和获取日期。两份记录的对象、物理量、单位、位宽、采样率、激励、激励频率和样本数必须完全一致；数据按精确码值配对，缺码、重码或多码都会报错，不会静默丢弃。

比较结果采用“仿真值减测量值”，输出平均误差、平均绝对误差、RMSE、最大绝对误差，以及以实测 RMS 归一化的相对 RMSE；当实测 RMS 为零时，相对值为 `null`。后续上板测量必须先保存原始采集、采集参数、来源摘要和授权记录，再使用该工具生成可复核报告。
