# 码密度测试与数字重建

BitForge 用同一套转换器求解器生成随机斜坡或独立随机相位正弦激励，也能直接分析仪器导出的逐码计数。所有电压都以理想 LSB 表示。直方图数组的下标就是无符号输出码。

## 两种激励

`simulateUniform(adc, options)` 在 `[low, high)` 内抽取确定性均匀随机输入。全量程测试使用 `low = 0` 和 `high = 2^N`。均匀激励便于解释，不过实际斜坡源的线性度会直接进入被测结果。

`simulateSine(adc, options)` 为每个样本独立抽取 `[0, 2π)` 相位，再计算 `center + amplitude × sin(phase)`。这使逐码计数符合独立多项分布假设，适合统计区间。幅度必须越过两端量程。实际正弦源仍要独立检查幅度、直流偏置、相位噪声与采样同步。相干采样时整条记录共用一个起相，使用下文的相位覆盖实验。

两个模拟函数都返回 `transferExpected`。`expectedHistogram(adc, stimulus, samples)` 先求零失调的内部边界，再平移比较器失调并积分。超量程正弦仍能访问移出标称范围的阈值。反演用于线性评价时，再把边界裁至标称量程。`noiseSigma = 0` 时，积分得到当前模型的理论逐码计数。有比较器噪声时，它只作为无噪声基线。

## 看完整张直方图，至少要采多少点

一个 3 位理想 ADC 接满量程均匀随机输入，28 次里有一个码没出现。若事先只盯这个码，概率为 `(7/8)^28 ≈ 2.38%`。看过 8 个码才挑出空码时，按 5% 总风险分摊，每个码的阈值是 0.625%。这次还不足以报警。

网页和 CLI 的 `density` 结果给出同时筛查后值得复查的 `familyZeroHits`。设理想模型下最小单码概率为 p，码数为 M，独立抽取 N 次。任意码为空的概率至多为 `M × (1-p)^N`。取这个上界首次不超过 `1-confidence` 的 N 作为保守预算 `coverageSamples`。上述例子为 39 次。概率无法分辨或预算超出安全整数时返回 `null`。各码计数不必独立，样本间仍须独立。激励偏差、相关采样和真实窄码都会影响解读。

无噪声大批次仿真按整数 LSB 索引平移后的阈值，桶内用二分查找跳过重合边界。保留每次随机抽样、正弦过驱及等号判为高码的规则。加入比较器噪声后逐位抽样。可用 `node --test tests/density.test.mjs` 和逐位转换器核对。

## 相干采样为何会制造 593 个空码

在[理想阵列](https://7w0nder5.github.io/016-bitforge/#ideal/phases)上，正弦峰峰值为满量程的 103%，中心为 50%，采样率 1 MHz，每条记录取 32,768 点。下表的周期数是整条记录中的正弦周期数。各行都使用无抖动、无噪声的模型。

| 阵列与起相 | 周期数 | 不同相位 | 空码 | 其中激励下有正宽度的码 |
| --- | ---: | ---: | ---: | ---: |
| 理想，0° | 1,376 | 1,024 | 593 | 593 |
| 理想，0.1° | 1,376 | 1,024 | 244 | 244 |
| 理想，0° | 1,377 | 32,768 | 0 | 0 |
| 失配，0° | 1,376 | 1,024 | 593 | 587 |
| 失配，0° | 1,377 | 32,768 | 6 | 0 |

设记录长度为 N，周期数为 C。每拍相位前进 C/N 圈，共有 P = N/gcd(N,C) 个相位。第一行每个相位重复 32 次，且在 0° 起相时，上升段和下降段会采到相同电压。把 32,768 个点当成独立样本，会将 593 个空码全部标为异常。固定频率比，简单地把 N 和 C 同时翻倍，仍然只测到原先的相位。改用相邻互素的周期数后，[失配阵列](https://7w0nder5.github.io/016-bitforge/#gradient/phases)中还有 6 个空码。静态边界独立确认了 255、508 至 511、767 的零宽度。

**怎样预测触发时刻的影响？** 假定每条记录的起相独立均匀分布，同一条记录内所有采样点共享这个起相。把码区间裁到正弦实际电压范围，按 `asin((x-center)/amplitude)/(2π)` 求出上升段对应的起止相位 a 和 b，单位为圈。下降段的相位范围是 `[1/2-b,1/2-a]`。每个区间乘 P，对 1 取余，得到一个相位格内的两段覆盖。端点是否包含对连续起相概率没有影响，逐点仿真仍按等于阈值时取较高码。

- 每段长度 w = P(b−a)。若 w ≥ 1，至少一段覆盖整个相位格。
- 否则两段起点的相对距离 d 为 `P(1/2-b-a)` 的小数部分。两段弧之间未覆盖的总长度为 `max(0,d-w) + max(0,1-d-w)`，即该码为空的概率。
- 只对正宽度码求和，得到随机起相下平均遗漏的可达码数。第一行的理论均值为 373.479。这个均值不代表单条记录的上限，也不能把各码的漏采概率相乘。

**如何检查比较器的等号？** 理想 10 位阵列，正弦峰峰值设为 300% FS、中心设为 0% FS，起相 0°，每周期取 12 点。30° 和 150° 的输入同为 1,536 × 0.5 = 768 LSB。导出的直方图中，码 768 应出现两次，码 767 应为零次。起相调到 0.0000001° 后，两码各出现一次。相位栅格在转弧度前对半幅角精确取值，避免浮点正弦的舍入误差改变等号判决。

`zeroSupport` 统计正弦激励下概率为零的码。过驱可能测到静态额定量程之外的码。只在正弦极值处恰好命中的码，对随机起相仍有零命中概率。判断额定量程缺码请另查静态转移曲线。

```sh
node cli.mjs phases examples/ideal.json
node cli.mjs phases examples/ideal.json 32768 1376 0.1
node cli.mjs phases examples/gradient.json
node --test tests/phases.test.mjs
```

后三个参数一起提供，依次为点数 N（4 至 1,048,576 的整数）、周期数 C（正整数，严格低于 N/2）和起相（0 至 360 度）。省略时使用 32768、1376 和 0。若周期数与点数有公因子，程序还会比较最近的互素周期数，等距时选择较高频率。设置由相干采样面板单独保存到 JSON。两端都在 `result.cases` 给出逐码计数 `counts`、随机起相漏采概率 `miss` 和误套独立检验的标记数 `iidFlagsIfMisapplied`。

相位去重依赖每次转换都从相同状态开始。频率漂移、抖动、比较器噪声或跨样本记忆会改变结果。互素也不能保证任意窄码都会出现。[独立回归](../tests/phases.test.mjs)按时间顺序逐拍计算，并在三种短记录下各取 8,192 个等距起相，核对每个码的漏采概率。一个码的漏采范围最多有两段，每段中点积分的误差至多为一个网格，故逐码允许绝对误差为 2/8192。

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

模拟结果的精确字段包括 `kind`、`counts`、`samples`、`seed`、激励参数、`noiseSigma`、`sampling` 和 `transferExpected`。直方图分析的精确字段包括 `kind`、`size`、`samples`、`confidence`、`counts`、`expected`、`probabilities`、`expectedZeroProbability`、`edges`、`centers`、`dnl`、`inl`、`zeroHits`、`statisticallyUnexpectedZeroHits`、`familyZeroHits`、`perCodeRisk`、`coverageSamples`、`zeroHitUpperProbability`、`peakDnl` 和 `peakInl`。未知模拟参数会直接报错。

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

该阈值逐码计算。需要控制整次测试的误报率时，请另看 `familyZeroHits`。对于导入的计数，CLI 会标出 `sampling: "unverified-import"`。缺少原始采样顺序、时钟信息和激励记录时，无法从汇总计数判断独立性。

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
