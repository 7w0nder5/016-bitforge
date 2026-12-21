# FFT 动态测试与码值重建

BitForge 的频谱模块接受两类输入。`simulateCodes` 生成带采样时刻抖动和逐次比较噪声的 SAR 码流，`analyzeCodes` 直接分析已有的整数码流。浏览器和 Node.js 共用 [src/spectrum.mjs](../src/spectrum.mjs)，模块不访问网络、时钟或文件系统。

## 复现实验

以下例子采用 4,096 点、每秒 4,096 次采样和 31 Hz 输入。记录中恰好包含 31 个周期，矩形窗不会产生端点不连续。

```js
import { compile, ideal, transfer } from '../src/sar.mjs'
import { analyzeCodes, compareReconstructions, simulateCodes } from '../src/spectrum.mjs'

const adc = compile(ideal(12))
const capture = simulateCodes(adc, {
  length: 4096,
  sampleRate: 4096,
  toneFrequency: 31,
  amplitude: 1900,
  seed: 16001
})
const report = analyzeCodes(capture.codes, {
  sampleRate: 4096,
  toneFrequency: 31,
  window: 'rectangular'
})
```

测试记录得到约 73.17 dB 的 SINAD 和 11.86 bit 的 ENOB。运行 `node --test tests/spectrum.test.mjs` 可以复算。数值受代码版本约束，项目文档引用结果时应同时保留测试提交和参数。

电容失配实验可以把静态传输特性给出的码中心作为重建表。

```js
const centers = transfer(adc).centers
const comparison = compareReconstructions(capture.codes, {
  sampleRate: 4096,
  toneFrequency: 31,
  centers,
  window: 'rectangular'
})
```

`raw` 使用 `code + 0.5`，`calibrated` 使用传入的 `centers[code]`。中心表只要求覆盖码流中的全部码且每项有限，因此也能载入外部标定给出的任意重建值。模块不会把静态仿真产生的中心表冒充实际标定结果。

## 精确接口

`simulateCodes(adc, options)` 要求 `adc` 来自 `compile`。允许的 `options` 如下。

| 字段 | 单位与约束 | 含义 |
| --- | --- | --- |
| `length` | 64 到 65,536 的 2 的整数次幂 | 记录长度 |
| `sampleRate` | Hz，正数 | 标称采样率 |
| `toneFrequency` | Hz，范围在 0 与 `sampleRate / 2` 之间 | 正弦输入频率 |
| `amplitude` | 理想 LSB，正数 | 正弦峰值 |
| `common` | 理想 LSB，默认为量程中点 | 输入直流电平 |
| `phase` | rad，默认为 0 | 初相位 |
| `jitterRms` | s，非负，默认为 0 | 每次采样独立的高斯时刻误差 |
| `comparatorNoiseRms` | 理想 LSB，非负，默认为 0 | 每一次逐位比较独立的高斯阈值误差 |
| `seed` | 0 到 4,294,967,295 的整数 | 确定性随机种子 |

返回值保留 `codes`、`input`、`sampleTimes` 和全部采样条件。`clippedLow` 与 `clippedHigh` 记录加入抖动后落在标称量程之外的输入点数。码流存为 `Uint16Array`，输入和采样时刻存为 `Float64Array`。

`analyzeCodes(codes, options)` 接受普通数组或整数类型数组。码数采用与 FFT 相同的长度约束。基波还必须离直流和奈奎斯特频率各至少一个 FFT 频点。允许的 `options` 如下。

| 字段 | 约束 | 含义 |
| --- | --- | --- |
| `sampleRate` | Hz，正数 | 采样率 |
| `toneFrequency` | Hz，范围在第一奈奎斯特区间内 | 已知输入基波 |
| `centers` | 可省略的一维有限数值表 | 每个码的重建值 |
| `window` | `rectangular`、`hann` 或 `blackmanHarris92` | 周期窗函数 |
| `harmonics` | 2 到 20，默认为 5 | 纳入失真功率的最高谐波阶次 |
| `mainLobeBins` | 0 到 32 的整数 | 基波和谐波两侧各积分多少个频点 |

默认积分半宽按窗函数分别设为 0、2 和 4 个频点。返回值中的重要字段如下。

| 字段 | 定义 |
| --- | --- |
| `frequencyHz` | 从直流到奈奎斯特频率的频标 |
| `magnitudeDbc` | 各频点功率相对于已积分基波功率的 dBc |
| `snrDb` | 基波功率除以去除直流、基波和指定谐波后的噪声功率 |
| `sinadDb` | 基波功率除以去除直流和基波后的全部功率 |
| `thdDb` | 指定谐波功率之和除以基波功率 |
| `sfdrDb` | 在基波带外定位最高谱线，以该点为中心用与基波相同的积分半宽求杂散功率。两者功率比取 10 log₁₀，重叠的基波频点只计入基波。相近的多个杂散会混合 |
| `enobBits` | `(SINAD - 1.76) / 6.02` |
| `coherentGain` | 窗系数均值 |
| `equivalentNoiseBandwidthBins` | 以 FFT 频点宽度表示的等效噪声带宽 |
| `warnings` | 可直接交给界面解释的诊断代码 |

单边谱对直流和奈奎斯特点保留原功率，其余频点乘以 2。谐波超过奈奎斯特频率时折回第一奈奎斯特区间。纯直流记录、基波带内没有交流功率和无法覆盖实际码值的中心表都会抛出 `RangeError`。

当前诊断代码有两个精确值。

- `specified-tone-band-does-not-contain-largest-line` 表示输入的 `toneFrequency` 所在积分带没有包含记录中的最大谱线。应先核对采样率和激励频率。
- `harmonic-band-overlap` 表示至少两个积分带重合。此时谐波功率按频点并集计算，不能把每一阶谐波解释为彼此独立的测量。

## 窗函数与采样条件

相干采样满足下式，其中记录包含整数个输入周期。

\[
\frac{f_\mathrm{in}}{f_\mathrm{s}}=\frac{M}{N}
\]

矩形窗适合相干记录。非相干记录存在端点不连续，能量会扩散到相邻频点。Hann 窗和四项 92 dB Blackman–Harris 窗能压低远端旁瓣，同时扩大主瓣和等效噪声带宽。`mainLobeBins` 明确决定积分范围，改变它会改变 SNR、SINAD、THD 和 SFDR，因此导出结果时必须一并保存。

模块把基波频率作为测试条件输入，不从最大谱线反推。这样可以在存在大杂散时保持定义稳定。`measuredPeakBin` 和 `warnings` 用于发现频率填错。频率、窗、积分半宽、谐波阶数或记录长度不同的报告不能直接比较。

## 噪声模型与边界

模拟中的时刻抖动对每个样点独立取高斯分布。对单一正弦波，只有抖动起作用时的理论上限为

\[
\mathrm{SNR}_{j}=-20\log_{10}(2\pi f_\mathrm{in}t_{j,\mathrm{rms}})
\]

测试使用 14 bit 理想 SAR、1 MS/s、约 196.35 kHz 的相干输入和 10 ns RMS 抖动，计算值与该式的差小于 0.25 dB。比较器噪声在 SAR 的每一次逐位判决上独立加入，因而不是转换结束后给码值添加白噪声。

仿真没有包含信号源相噪、采样保持带宽、参考缓冲瞬态、基板耦合、温漂和测试仪器本底。对实际码流得到的频谱同时包含器件、信号源、时钟、电源、布局和采集链路的共同影响。中心 LUT 改善数字重建误差的结果也不等于电路中的缺码被恢复，宽度为零的码没有观测样本可供重建。

## 依据

- Analog Devices 的 [MT-003](https://www.analog.com/media/en/training-seminars/tutorials/MT-003.pdf) 给出 SNR、SINAD、THD、SFDR 和 ENOB 的定义与关系。
- Analog Devices 的 [Coherent Sampling vs. Window Sampling](https://www.analog.com/en/resources/technical-articles/coherent-sampling-vs-window-sampling.html) 说明整数周期相干采样和非相干情况下的窗处理。
- Analog Devices 的 [Automating ADC Data Collection](https://www.analog.com/en/resources/technical-articles/automating-adc-data-collection.html) 说明同步信号源、频点间隔、FFT 动态指标和码密度测试条件。
- Analog Devices 的 [AN-501](https://www.analog.com/media/en/technical-documentation/application-notes/AN-501.pdf) 推导正弦输入下的抖动 SNR 上限。
