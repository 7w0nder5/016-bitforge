# 码密度测试与数字重建

BitForge 用同一套转换器求解器生成随机斜坡或独立随机相位正弦激励，也能直接分析仪器导出的逐码计数。所有电压都以理想 LSB 表示。直方图数组的下标就是无符号输出码。

## 两种激励

`simulateUniform(adc, options)` 在 `[low, high)` 内抽取确定性均匀随机输入。全量程测试使用 `low = 0` 和 `high = 2^N`。均匀激励便于解释，不过实际斜坡源的线性度会直接进入被测结果。

`simulateSine(adc, options)` 为每个样本独立抽取 `[0, 2π)` 相位，再计算 `center + amplitude × sin(phase)`。这使逐码计数符合独立多项分布假设，适合统计区间。幅度必须轻微越过两端量程。实际正弦源可以经过窄带滤波，但仍要独立检查幅度、直流偏置、相位噪声与采样同步。等间隔相干采样的各相位由确定序列覆盖，不满足这里采用的独立抽样区间假设，因此留给 FFT 动态测试处理。

两个模拟函数都返回 `transferExpected`。`expectedHistogram(adc, stimulus, samples)` 先求零失调的内部边界，再平移比较器失调并积分。超量程正弦仍能访问移出标称范围的阈值。反演用于线性评价时，再把边界裁至标称量程。`noiseSigma = 0` 时，积分得到当前模型的理论逐码计数。有比较器噪声时，它只作为无噪声基线。

## 精确参数契约

| 函数 | 参数 | 允许范围与默认值 |
| --- | --- | --- |
| `simulateUniform` | `samples` | 安全整数 1–100,000,000，默认 131,072 |
|  | `seed` | 32 位无符号整数，默认 16,001 |
|  | `low`, `high` | 有限跨度，覆盖 [0, adc.size]，默认 0 和 `adc.size` |
|  | `noiseSigma` | 0–`adc.size` LSB，默认 0 |
| `simulateSine` | `samples` | 安全整数 1–100,000,000，默认 131,072 |
|  | `seed` | 32 位无符号整数，默认 16,002 |
|  | `center` | 有限 LSB 值，默认 `adc.size / 2` |
|  | `amplitude` | 大于 0 且不大于 `2 × adc.size` LSB，默认 `0.515 × adc.size`，并且必须越过两端量程 |
|  | `noiseSigma` | 0–`adc.size` LSB，默认 0 |
| `analyzeHistogram` | `confidence` | 大于 0.5 且小于 1，默认 0.95 |
| `validateLut` | `samples` | 安全整数 1–10,000,000，默认 65,536 |
|  | `seed` | 32 位无符号整数，默认 16,003 |
|  | `low`, `high` | `0 ≤ low < high ≤ adc.size`，默认覆盖全量程 |
|  | `noiseSigma` | 0–`adc.size` LSB，默认 0 |

模拟结果的精确字段包括 `kind`、`counts`、`samples`、`seed`、激励参数、`noiseSigma`、`sampling` 和 `transferExpected`。直方图分析的精确字段包括 `kind`、`size`、`samples`、`confidence`、`counts`、`expected`、`probabilities`、`expectedZeroProbability`、`edges`、`centers`、`dnl`、`inl`、`zeroHits`、`statisticallyUnexpectedZeroHits`、`zeroHitUpperProbability`、`peakDnl` 和 `peakInl`。未知模拟参数会直接报错。

正弦输入的累计分布是

```text
F(x) = 1/2 + asin((x - center) / amplitude) / π
```

因此，累计计数为 `Hc[k]`、总计数为 `S` 时，内部转换边界估计为

```text
T[k] = center - amplitude × cos(π × Hc[k - 1] / S)
```

这一反演与 IEEE 1241 的正弦直方图方法一致。该方法要求转换器单调且无迟滞。出现码顺序交换、明显动态记忆或迟滞时，仅靠直方图可能产生误导，需要联用动态测试。[IEEE 1241-2010 第 6.3.3 和 6.4 节](https://class.ece.iastate.edu/djchen/ee509/2018/IEEE1241-2011.pdf#page=51)

## 分析实测计数

`analyzeHistogram(counts, stimulus, confidence)` 接受 `2^N` 个非负整数计数。均匀激励说明严格写成 `{kind:'uniform', low, high}`，正弦激励说明严格写成 `{kind:'sine', center, amplitude}`。

返回值保留原计数、理想逐码概率、理论计数、边界、码中心、DNL、INL 和峰值。首尾码包含量程外饱和样本，内部边界由累计概率反演。正弦理论逐码计数来自反正弦概率积分，计算关系也可与 Analog Devices 的直方图测试说明交叉核对。[Histogram Testing Determines DNL and INL Errors](https://www.analog.com/en/resources/technical-articles/histogram-testing-determines-dnl-and-inl-errors.html)

`zeroHits` 只表示当前记录中某一码出现零次。它不等同于物理缺码。若一条记录共有 `S` 个独立样本，在给定 `confidence` 下，零次命中的单侧概率上界为

```text
p_upper = 1 - (1 - confidence)^(1 / S)
```

`statisticallyUnexpectedZeroHits` 表示理想转换器在所给激励下出现该零计数的概率低于 `1 - confidence`。这是统计异常提示，仍不能独立证明转换器在所有工作条件下缺码。噪声相关性、激励覆盖不足和采集丢样都会破坏独立样本假设。

该阈值逐码计算，没有进行全码空间的多重比较修正。需要控制整次测试的误报率时，应在测试计划中先确定逐码阈值或使用同时区间。

## 数字 LUT 校准

`buildLut(analysis)` 把估计的模拟码中心复制为数字重建 LUT。`evaluateLut(codes, references, lut)` 用已有输出码和高准确度参考输入比较名义重建 `code + 0.5` 与 LUT 重建。

`validateLut(adc, lut, options)` 生成一条新的均匀随机序列作为留出集。训练和留出必须使用不同的 `seed`，而且留出输入不得参与边界估计。函数报告原始 RMS、校正 RMS 和改善量 dB。这里的校准只改数字重建值，不会恢复物理缺码，也不会改善比较器噪声、采样抖动、建立时间或模拟前端失真。

## 复现实验

```sh
node --test tests/density.test.mjs
```

测试覆盖理想随机斜坡、独立随机相位正弦反演、真实传输边界理论计数、零计数判定、失配阵列的独立留出验证、外部参考输入接口和非法采集方案。浏览器与 Node.js 调用同一个 `src/density.mjs` 模块。

## 仪器边界

软件仿真无法证明实际芯片的单调性或校准保持时间。台架验证还需记录参考源溯源、输入滤波器、采样时钟关系、模拟输入建立时间、电源与温度范围。若校准值写入固件或非易失存储，还需增加格式版本、校验和、掉电写入恢复与回滚测试。当前模块只生成浮点 LUT，不定义任何设备写入协议。
