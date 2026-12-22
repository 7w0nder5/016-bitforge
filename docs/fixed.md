# 逐位加权定点校正器

`fitBits` 返回一个偏置系数和每个输出位的残差系数。BitForge 的硬件重建严格实现下式，其中 `b1` 是最高位，`bBITS` 是最低位。

```text
reconstructed = code + 0.5 + C0 + Σ ((bi = 1) ? Ci : -Ci)
```

这套结构只保存 `BITS + 1` 个有符号系数。它适合 `src/project.mjs` 的逐位回归模型。任意逐码中心表仍应使用 `rtl/reconstruct.v` 的 ROM。

## JavaScript 接口

```js
import { train } from './src/project.mjs'
import { createFixed, correctCode, compareFixed } from './src/fixed.mjs'

const learned = train(adc, seed)
const fixed = createFixed(adc.bits, learned.coefficients)
const one = correctCode(417, fixed)
const comparison = compareFixed(learned.coefficients, fixed)
```

`createFixed(bits, coefficients, options)` 要求系数顺序与 `fitBits` 完全一致。允许的选项如下。

| 名称 | 默认值 | 允许范围 |
| --- | ---: | ---: |
| `outputFractionBits` | 6 | 1–12 |
| `coefficientFractionBits` | 12 | `outputFractionBits`–24 |
| `coefficientWidth` | 24 | 8–32 |

系数先在 `coefficientFractionBits` 位小数处取整，半整数向正无穷取整。重建累加器保留该精度。输出降到 `outputFractionBits` 时再次按同一规则舍入，最后饱和到无符号 `[0, 2^(BITS + outputFractionBits) - 1]`。

返回契约名为 `bitforge.fixed.v1`。`quantized` 是有符号整数系数，`verilogParameters` 可直接放在 `bit_corrector` 或 `bit_corrector_core` 实例名之前，`memoryText` 是每行一个 `COEFF_WIDTH` 位二补码十六进制系数。`correctCode` 返回 `word`、换算到 LSB 的 `value`、`saturated`、舍入前的 `accumulator` 和舍入后的 `rounded`。

## 导出

```sh
node tools/fixed.mjs examples/gradient.json parameters > bit-corrector-parameters.vh
node tools/fixed.mjs examples/gradient.json memory > coefficients.mem
node tools/fixed.mjs examples/gradient.json report > fixed-report.json
```

`parameters` 输出包含 `BITS`、三个定点位宽和 `C0`–`C14` 的完整 Verilog 参数覆盖。`memory` 输出只包含当前分辨率所需的 `BITS + 1` 个系数。项目读取、硅片模型和训练种子都经过现有 `inspect` 与 `train` 路径，没有另建一套训练算法。

当前 [bit_corrector.v](../rtl/bit_corrector.v) 直接使用参数。系数存储器文本用于需要寄存器装载或片上总线更新系数的集成层。该集成层必须按行号保持 `C0`、MSB 至 LSB 的顺序，并处理复位后的系数有效状态。仓库没有定义特定总线或非易失存储协议。

## RTL 时序

`bit_corrector_core` 是组合模块。`bit_corrector` 在一个上升沿接受 `valid` 和 `code`，同一沿把计算结果写入输出寄存器，随后 `ready` 高一个周期。同步 `reset` 清除 `ready`、`value` 和 `saturated`。`valid` 为低时保持输出值并拉低 `ready`。

组合路径包括逐位的条件加减、输出舍入和两端饱和比较。它没有乘法器。当前 RTL 没有加入内部流水级，因此目标频率必须通过目标工艺的静态时序分析确定。若系统频率无法满足，应在系统接口允许增加延迟后分级累加。不能只依据通用 Yosys 单元数推断 FPGA 或 ASIC 的最高频率。

## ROM 与逐位结构对照

固定的 10 位 `gradient` 工程使用 16 位 Q10.6 输出。验证记录在 [fixed.json](../validation/fixed.json)。

| 项目 | 逐码 ROM | 逐位加权 |
| --- | ---: | ---: |
| 配置存储 | 16,384 bit | 264 bit |
| 相对存储 | 1 | 1 / 62.0606 |
| 浮点模型误差 RMS | 0.00450677 LSB | 0.00451114 LSB |
| 浮点模型峰值误差 | 0.00780334 LSB | 0.00817652 LSB |
| Yosys 通用映射单元 | 683 | 550 |

两种结构的 1,024 个输出中有 9 个量化字不同，差异来自先量化回归系数再累加。该工程中两者都没有饱和。ROM 可以表示任意逐码映射，并可能映射到 FPGA 的块 RAM。逐位结构的配置量随位数线性增长，能表示的函数受逐位回归形式限制。通用映射单元数只说明这一次固定系数、Yosys 0.72 和通用门映射的结果，不等同于目标器件面积、时钟或功耗。

## 可复查验证

```sh
node --test tests/fixed.test.mjs
python validation/fixed.py
```

JavaScript 测试覆盖 3–14 位、项目训练系数、二补码文本、半值舍入、上饱和、下饱和和非法位宽。Python 独立整数模型复算全部 10 位输入码，与 JavaScript 的 1,024 个字逐项一致。

验证脚本要求 `yowasp-yosys` 位于 `PATH`。本次记录使用 YoWASP Yosys 0.72。组合形式检查覆盖 `gradient` 工程的 1,024 个码，以及上下饱和配置各 8 个码。SAT 证明没有找到不一致输入。另一个 6 步时序检查覆盖复位、有效脉冲、输出保持和单拍对应关系。脚本还用相同输出位宽分别综合 ROM 与逐位结构，并把工具版本、误差和单元统计写入 `validation/fixed.json`。工具缓存写入项目的 `out/yowasp-cache`，不要求上级目录可写。

## 上板前检查

目标实现还需完成时序约束、布局布线后的建立保持检查、系数跨时钟域策略、复位释放、系数版本与校验和、更新中断恢复和温度电压角验证。若系数可在线更新，更新期间应冻结转换结果或使用双缓冲原子切换。当前验证只覆盖纯数字校正，不覆盖 ADC 比较器亚稳态、采样保持、参考电压或模拟前端误差。
