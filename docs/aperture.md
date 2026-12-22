# 采样孔径与动态性能分离实验

这组实验回答三个彼此独立的问题。

1. 在采样抖动和比较器噪声保持不变时，提高输入频率会怎样改变 ENOB。
2. 在输入频率和比较器噪声保持不变时，提高采样孔径抖动会怎样改变 ENOB。
3. 在输入频率和采样抖动保持不变时，提高逐次比较噪声会怎样改变 ENOB。

每个扫描点包含多次独立采集。每次采集使用经过整数散列分流且可复算的 32 bit 随机种子，避免分流间隔与底层发生器的状态步长重合。原始码重建与码中心 LUT 重建共用同一条码流。结果报告全部独立采集值、均值、样本标准差、中位数、5% 和 95% 分位数以及极值。

## 固定研究

[src/aperture-study.mjs](../src/aperture-study.mjs) 提供 `runApertureStudy()`。固定研究使用 12 bit SAR、2 MS/s、4,096 点记录和 1,900 LSB 峰值输入。电容误差按电容值平方根缩放，误差向量和随机种子均固定在源码中。该配置是可复算的仿真研究，不代表某一流片工艺的统计模型。

| 扫描轴 | 扫描值 | 保持不变的量 |
| --- | --- | --- |
| 输入频率 | 25、100、250、450、700、900 kHz | 1 ns RMS 抖动、0.25 LSB RMS 比较噪声 |
| 孔径抖动 | 0、0.1、0.25、0.5、1、2、5、10 ns RMS | 请求频率 700 kHz、0.25 LSB RMS 比较噪声 |
| 比较器噪声 | 0、0.1、0.25、0.5、1、2、4、8 LSB RMS | 请求频率 250 kHz、零孔径抖动 |

请求频率会映射到最近的奇数 FFT 频点，使一条记录恰好包含整数个周期。2 的整数次幂记录长度与奇数周期数互质，能遍历全部采样相位。输出同时保留 `requestedFrequency`、实际 `toneFrequency` 和 `bin`，图表必须使用实际频率计算抖动上限。

## 核心 API

`coherentTone(sampleRate, length, requestedFrequency)` 返回以下字段。

| 字段 | 含义 |
| --- | --- |
| `requestedFrequency` | 调用者请求的频率，Hz |
| `toneFrequency` | 最近奇数 FFT 频点对应的实际频率，Hz |
| `bin` 与 `cycles` | FFT 频点编号和记录内周期数 |
| `relativeError` | 实际频率相对请求频率的变化量 |

`runAperturePoint(adc, options)` 执行一个多次采集点。允许的 `options` 有精确集合 `length`、`sampleRate`、`requestedFrequency`、`amplitude`、`common`、`phase`、`repetitions`、`jitterRms`、`comparatorNoiseRms`、`seed`、`centers`、`window`、`harmonics`、`mainLobeBins`。`repetitions` 范围为 2 到 64。`centers` 省略时 `calibrated` 为 `null`。

点结果的 `raw` 和 `calibrated` 都包含五项指标。

- `enobBits`
- `sinadDb`
- `snrDb`
- `thdDb`
- `sfdrDb`

每项指标具有 `values`、`min`、`p05`、`median`、`p95`、`max`、`mean` 和 `standardDeviation`。`captures` 保存每次采集的种子、削顶计数和频谱警告。非零抖动点还给出 `jitterLimitDb`。零抖动没有有限的纯抖动 SNR 上限，该字段返回 `null`。

`runApertureSweep(adc, options)` 只允许以下三个 `variable` 值。

- `requestedFrequency`
- `jitterRms`
- `comparatorNoiseRms`

`values` 必须严格递增且包含 2 到 64 项。其余字段沿用点选项。频率扫描若有两个请求值映射到同一 FFT 频点会直接失败，避免图上出现两个实为同一激励的点。

`findEnobDrop(points, options)` 从实际中位数曲线查找相对第一个扫描点跌落 `dropBits` 的首次跨越。`reconstruction` 只能为 `raw` 或 `calibrated`。返回的 `lowerValue` 和 `upperValue` 是实际包围阈值的扫描点，`threshold` 是两点之间的线性插值。扫描没有跨越时 `observed` 为 `false` 且 `threshold` 为 `null`，不能把末端点外推成阈值。

## 为什么校准曲线可能更早下跌

码中心 LUT 能去除固定电容权重误差，却不能撤销每次采集变化的时刻抖动或逐次比较噪声。原始曲线受固定失配限制时，增加少量随机误差可能不明显。校准曲线移除固定失配后，随机误差成为主要限制，因而相对自身高基线的 0.5 bit 跌落会在更小的抖动或噪声处出现。这表示限制因素已经改变，不表示 LUT 使硬件噪声增大。

## 长扫描

以下命令运行 1,800 秒，目标 CPU 占空比为 15%。每一批完整执行三条曲线和全部独立采集。

```sh
node tools/aperture.mjs --seconds 1800 validation/aperture-long .15 16016001
```

输出目录包含以下证据。

| 文件 | 内容 |
| --- | --- |
| `config.json` | 启动时间、参数和五个源文件的 SHA-256 |
| `batches.jsonl` | 每批种子、运行时间、CPU 时间、三条 ENOB 曲线和六个跌落阈值 |
| `last-study.json` | 最后一批的完整分位数、采集种子与诊断信息 |
| `summary.json` | 总时长、批数、CPU 时间、峰值内存和各阈值的批间范围 |
| `failure.json` | 只有执行异常时才生成的失败快照 |

执行器使用单调时钟决定结束时间。批间暂停时间按上一批计算耗时和目标占空比计算。`cpuSeconds / seconds` 是运行结束后应检查的实际进程占用比例。

## 30 分钟实跑结果

固定源码版本的长扫描已于 2026-12-22 完成。`validation/aperture-long/summary.json` 记录了 1,804.391 秒、222 个完整批次、274.719 CPU 秒和 139 MiB 峰值 RSS。实际进程 CPU 时间占墙钟时间的 15.225%。`batches.jsonl` 恰有 222 行和 222 个不同的批次种子，没有生成 `failure.json`。最后一批包含 22 个扫描点、每点 7 次采集，共 154 次采集和 630,784 个转换码，没有削顶或频谱诊断警告。

下表给出 222 批中位数曲线经过线性插值得到的 0.5 bit ENOB 跌落阈值范围。每一批的六个阈值都有相邻扫描点包围，没有使用扫描范围之外的外推。

| 扫描轴 | 原始码重建 | 码中心 LUT 重建 |
| --- | ---: | ---: |
| 输入频率 | 421.699–450.768 kHz | 60.903–63.524 kHz |
| 孔径抖动 RMS | 0.6079–0.6361 ns | 0.06182–0.06591 ns |
| 比较器噪声 RMS | 4.881–5.076 LSB | 0.3571–0.3709 LSB |

这些范围是批间随机波动范围，不是置信区间。原始曲线首先受固定电容失配限制，基线 ENOB 较低。LUT 去除固定权重误差后提高了基线，同时让频率相关抖动和逐次比较噪声更早达到相对自身基线的 0.5 bit 跌落。阈值差异应按限制因素转移解释。

## 解释边界

抖动模型对每次采样时刻加入独立高斯误差。比较器模型对 SAR 的每一次逐位比较加入独立高斯阈值误差。二者没有覆盖有色相噪、确定性时钟杂散、比较器迟滞、亚稳态、参考电压回跳、采样保持带宽和版图耦合。

本实验中的校准表直接来自同一静态传输模型，用来隔离固定权重误差与随机动态误差。这是理想知情对照。实际系统需要用独立标定数据估计 LUT，并在留出采集上验证。

对单频正弦波，纯孔径抖动的 SNR 上限采用

\[
\mathrm{SNR}_{j}=-20\log_{10}(2\pi f_\mathrm{in}t_{j,\mathrm{rms}})
\]

模块通过 `jitterLimitDb` 复算该值。仿真 ENOB 还同时受量化、失配、比较器噪声和谐波影响，因此不能把该式直接换算出的 ENOB 当作完整模型结果。

## 依据

- Analog Devices [MT-003](https://www.analog.com/media/en/training-seminars/tutorials/MT-003.pdf) 给出 SINAD、SNR、THD、SFDR 和 ENOB 的定义。
- Analog Devices [Coherent Sampling vs. Window Sampling](https://www.analog.com/en/resources/technical-articles/coherent-sampling-vs-window-sampling.html) 给出整数周期相干采样条件及窗处理边界。
- Analog Devices [AN-501](https://www.analog.com/media/en/technical-documentation/application-notes/AN-501.pdf) 推导正弦输入的孔径抖动 SNR 上限。
