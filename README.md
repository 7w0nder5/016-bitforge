# BitForge · SAR ADC 电路与数字校准 · 016

**一颗 10 位 ADC 缺了 6 个码，数字校准后还能测出 9.93 位的 ENOB 吗？**

[在线实验台](https://7w0nder5.github.io/016-bitforge/) · [数字校准](https://7w0nder5.github.io/016-bitforge/#fit) · [批次实验](https://7w0nder5.github.io/016-bitforge/#study) · [离线包](https://github.com/7w0nder5/016-bitforge/releases/latest) · [English](README.en.md)

可以。默认仿真中，用 2,048 对已知输入和输出码拟合逐位校正量。对同一条 4,096 点正弦记录，SINAD 从 51.66 dB 升至 61.57 dB，ENOB 从 8.29 升至 **9.93 bit**。切到静态线性，255、508–511 和 767 的输入区间宽度依然是零。这组频谱指标无法证明所有输出码可达。

[![点击版图单元，跟踪 10 次试探和判决](docs/array.png)](https://7w0nder5.github.io/016-bitforge/#gradient)

**[多放一个周期，593 个空码去哪里了？](https://7w0nder5.github.io/016-bitforge/#ideal/phases)** 理想 10 位 ADC 采 32,768 点，输入正弦恰好走过 1,376 周期。每个相位重复 32 次，593 个码一次也没出现。只把周期数改成 1,377，空码降到 0。换成[失配阵列](https://7w0nder5.github.io/016-bitforge/#gradient/phases)仍有 6 个。运行 `node cli.mjs phases examples/ideal.json`，按[相位覆盖推导](docs/density.md)检查起相和码宽的作用。

**[频率锁定，能否只改触发时刻？](https://7w0nder5.github.io/016-bitforge/#ideal/phases)** 每次仍采 32,768 点、1,376 周期，四次共采 131,072 点。从 0° 原地重复仍漏掉 593 个可达码。改为每次前移 0.087890625°，四条记录合并后覆盖全部 1,024 个码。按 1 MHz 采样率折算，触发间隔在整条记录的基础上增加约 5.814 ns。任意共同起相下，每次触发附加误差的绝对值严格小于 0.7321 ns 即足够。

运行 `node cli.mjs triggers examples/ideal.json 32768 1376 0 4`，对照原地重复、独立随机和等间隔触发。换成 `examples/gradient.json`，四次仍漏掉码 575。把末项改成 5，剩下的 6 个空码均为零宽度。[误差界与适用条件](docs/density.md) · [逐样本核对及越界反例](tests/phases.test.mjs)。这些是无噪声模型的采集规划结果，尚未用仪器测量触发误差。

**频偏上下限都通过，为什么中间会漏 122 个码？** 在[相干采样](https://7w0nder5.github.io/016-bitforge/#ideal/phases)查看“频偏会抵消触发步长吗？”。按上面的四条记录连续采集，输入频率相对采样率偏差为 −0.2 或 +0.2 ppm 时，0° 起相、无附加误差的仿真均覆盖全部码。偏差约 −0.177428 ppm 时，累计漂移恰好抵消计划的延时，四条记录重复同一组采样点，漏掉 **122** 个可达码。

运行 `node cli.mjs clocks examples/ideal.json 32768 1376 0 4 0.2 0.1`。若每条记录前重建共同相位基准，在恒定频偏绝对值不超过 0.2 ppm、每次起相误差绝对值不超过 0.1 ns 时，四条即可保证覆盖。把末两项改成 `1 0.25`，首次有保证的方案变成五条。[推导与边界](docs/density.md) · [逐点时间轴复算](tests/phases.test.mjs)

**[iCEBreaker 数字校正器](fpga/README.md)** · 穷举 1,024 个输入码，RTL 和综合后网表的串口输出均与软件逐码一致。优化权重加法后，12 MHz 目标下布线估计由 9.21 升至 17.99 MHz。已生成位流，尚未上板。

**[哪些码决定了预测误差](docs/carry.md)** · 公开 Pico 数据的 4,092 个留出点中，B9 仅 4 点，却贡献 54.69% 的平方误差降幅。把它们排除后，其他进位组仍把 RMS 从 0.24629 降到 0.03893 LSB。运行 `node cli.mjs pico-ablation` 或查看[测量依据](docs/measurement-evidence.md)。

**[给定表长与位宽](rtl/carry_predictor.sv)** · 每折只用训练区段选择系数。固定 8 位小数，2 槽、8 槽和 12 槽的预测残差分别为 0.16576、0.05155、0.04333 LSB。用 `node cli.mjs pico-budget` 对照，再运行 `python -B validation/carry_budget.py` 逐码检查 RTL。这是独立的 12 位 DNL 预测器，10 位校正器的 ENOB 另用正弦仿真评估。

**[复算仿真](tests/static-vs-dynamic.test.mjs)** · `node --test tests/static-vs-dynamic.test.mjs`

同一段正弦采样里，哪些码只是没出现，哪些码的输入区间宽度确实为零？把采样计数、静态转移曲线和校准前后的 ENOB 放在一起核对。

BitForge 是一个电荷再分配 SAR ADC 实验台。用同一组 3–14 位阵列参数，追踪空间误差、电容切换、逐位判决、线性度和频谱，再把校准结果导出为 ROM 或逐位定点校正器。默认参考电压 2.048 V。示例工程均为仿真，[进位诊断](docs/carry.md)另用公开 Pico 实测图表的分组统计做对照。

在[网页版](https://7w0nder5.github.io/016-bitforge/)，按 `/` 或点放大镜，用中文、英文或编号查找。用方向键选择，按 `Enter` 打开。切换视图会保留当前数据，内置示例会另开标签页。

## 跟踪一次最高位判决

在仓库根目录运行 `node cli.mjs trace examples/gradient.json 510.3`。输入低于理想中点 512 LSB，实际最高位阈值约为 509.8 LSB，第一拍就保留了最高位。沿下方源码追踪切换、比较和控制时序。

[梯度阵列](examples/gradient.json) · [逐次逼近](src/sar.mjs) · [控制器](rtl/sar_control.v) · [逐拍验证](docs/rtl.md)

## 从电路到验收

| 想回答的问题 | 交互实验 | 方法与原始记录 |
| --- | --- | --- |
| 每次试探留 500 ps 够吗 | [RC 瞬态](https://7w0nder5.github.io/016-bitforge/#rc) | [电荷守恒、开关耗散与独立矩阵复算](docs/rc.md) |
| 怎样让空间梯度更少影响位权 | [版图优化](https://7w0nder5.github.io/016-bitforge/#layout) | [六个旋转方案和三种基准](docs/placement.md) |
| 只读输出码，有限的测量预算该花在哪 | [量测预算](https://7w0nder5.github.io/016-bitforge/#budget) | [匹配设计与配对统计](docs/campaign.md) |
| 哪两个电压点值得重测 | [两次补测](https://7w0nder5.github.io/016-bitforge/#recover) | [外部读数、计划、回传与区间证明](docs/probing.md) |
| 误差界报小了会怎样 | [误通过反例](https://7w0nder5.github.io/016-bitforge/#bias) | [故意违反输入假设的对照](validation/stress/report.json) |
| 抖动与比较噪声怎样限制 ENOB | [噪声扫描](https://7w0nder5.github.io/016-bitforge/#sweep) | [三轴扫描与 222 批复算](docs/aperture.md) |
| 逐位校准在硬件中如何实现 | [定点 RTL](https://7w0nder5.github.io/016-bitforge/#fixed) | [逐拍联仿](docs/rtl.md) · [存储与量化误差](docs/fixed.md) |

## 只看通过数，能选时钟吗

[开关分配实验](docs/rc.md)固定总电导，比较 8,192 片交织阵列。开关电导与标称位权成正比、底板寄生为 5% 时，每拍 50 ps 有 8,173 片通过线性限值，反而多于充分建立时的 7,721 片。但只有 6,561 片的边界位移都在 0.25 LSB 以内。把寄生改成 15%，同为 50 ps 时每片都有缺码。两套独立的电路求解程序复核了全部 491,520 条曲线的分组统计。

[![顶板瞬态与边界位移](docs/rc.png)](https://7w0nder5.github.io/016-bitforge/#rc)

## 三个可复查的实验

1. **[同一片阵列，改变连线](https://7w0nder5.github.io/016-bitforge/#gradient)**。输入 510.3 LSB，最高位阈值只有 509.7998 LSB，首次比较就保留最高位，最后输出 512。切换到中心镜像，保留每个物理位置上的误差，缺码数从 6 降为 0。
2. **[零命中就一定缺码吗](https://7w0nder5.github.io/016-bitforge/#sparse)**。用 4,096 次独立均匀输入测试理想 10 位阵列，18 个码一次也没有出现。增加样本数，再对照由全部比较器阈值求出的精确码宽。
3. **[校准要付出什么代价](https://7w0nder5.github.io/016-bitforge/#fit)**。在另取的 65,536 个均匀输入上，原始重建、直方图反演、逐位回归、已知真实区间中心的 RMS 分别为 1.25066、0.53941、0.29176 和 0.29033 LSB。回归表出现 3 处相邻下降，导入硬件前要检查单调性与饱和。

[![逐码校准量和独立验证结果](docs/fit.png)](https://7w0nder5.github.io/016-bitforge/#fit)

## 布局还是修调

10 位阵列的单元独立偏差标准差为 1.2%，纵向线性系数为 0.8%。对每种布局，使用相同的 4,096 组位置误差，再加入二次空间偏差。要求绝对 DNL 和 INL 的峰值都不超过 0.75 LSB。每个数字都是通过的模拟阵列数。

| 布局 | 仅线性项 | 加入 0.6% 二次项 | 加二次项并修调最高两位 |
| --- | ---: | ---: | ---: |
| 连续排列 | 0 | 0 | 0 |
| 中心镜像 | 3,864 | 83 | 4,092 |
| 镜像交织 | 3,896 | 3,894 | 4,095 |

镜像位置的一次项符号相反，二次项却相同。交织使各组电容分散到不同半径。在含二次项的 4,096 组误差中，修调前仅镜像达标的有 7 组，仅交织达标的有 3,818 组。修调后，两组数字缩小到 1 和 4。此时只看总通过数会掩盖两种布局各自失败的样本。[参数、判据与复现](docs/methods.md) · [批次数据](src/study.mjs)

[![三种布局在同一批位置误差下的结果](docs/study.png)](https://7w0nder5.github.io/016-bitforge/#study)

加入交叉项和四次项后，镜像与交织的排序还会改变。在另一组 65,536 片配对仿真中，镜像交织通过 28,998 片，旋转分组 λ = 0.1 通过 61,821 片。仅有独立随机偏差时，交织通过的反而多 127 片。打开下图可以在同一张位置误差场上切换分组，比较相邻边、缺码和误差分位数。

[![交织与旋转分组的空间误差对照](docs/layout.png)](https://7w0nder5.github.io/016-bitforge/#layout)

## 只有测量记录时，如何判断是否达标

在 [recover](https://7w0nder5.github.io/016-bitforge/#recover) 工程中，修调档位锁定后，首轮 14,322 条记录将最坏线性误差限制在 [0.59375, 0.78125] LSB。补测两个电压点后，上界降至 0.71875 LSB，可以确认通过。换到 [ambiguous](https://7w0nder5.github.io/016-bitforge/#ambiguous)，追加 16 次仍不足以判定。两组记录都能直接导出并重新导入。

[![局部补测收窄线性区间](docs/recover.png)](https://7w0nder5.github.io/016-bitforge/#recover)

同一批镜像阵列中，局部补测用 46,020 次新增读数判清 1,957 片，完整复扫用 53,286,024 次判清 1,992 片。两路各有一部分样本只有自己能判清。上述区间要求器件稳定且单调、每次参考源误差都在声明的硬界内。低报误差界会造成[错误的通过结论](https://7w0nder5.github.io/016-bitforge/#bias)。

## 从测量图表到数字逻辑

[进位诊断](https://7w0nder5.github.io/016-bitforge/#carry)把 [Markomo 公开的 Pico DNL 数据](https://pico-adc.markomo.me/INL-DNL/)按数字进位和码域分组。在相同的 4,092 个留出点上，预测 DNL 的 RMS 残差从恒零预测的 0.36371 降到 0.04332 LSB。它描述同一图表中可重复的结构，无法据此声称芯片已校准。

10 位 gradient 工程还可以比较 16,384 bit 的逐码 ROM 与保存 264 bit 系数的逐位校正器。两者有 9 个量化输出字不同。Icarus Verilog 联合检查控制器、ROM 与校正器，覆盖 534,065 拍和 40,440 次完整转换。配置存储量不等于实现面积。

[![复位、忙时启动和两条重建路径](docs/fixed.png)](https://7w0nder5.github.io/016-bitforge/#fixed)

## 运行与复现

**连续长测已通过 [420 个分钟记录](validation/seven-hours/progress.jsonl)和[结束摘要](validation/seven-hours/summary.json)核对。** 静态求解与转换内核运行 7 小时 5 秒，检查 69,725,184 组模拟阵列、57,074,322,456 个码区间。42,424,738,094 次码中心复查均与预期整数码一致。RC、频谱、硬件与浏览器另有[独立验证记录](docs/validation.md)。

解压离线包双击 `BitForge.html`，或直接打开源码里的 [docs/index.html](docs/index.html)。中英文界面均可离线使用。输入文件只在本地处理。命令行用 Node.js 22 或以上版本，无需安装运行时依赖。

```sh
node cli.mjs trace examples/gradient.json 510.3
node cli.mjs rc examples/gradient.json
node cli.mjs refine examples/recover.json
node cli.mjs bias
node cli.mjs calibrate examples/gradient.json
node cli.mjs fft examples/gradient.json
node cli.mjs density examples/gradient.json examples/counts.csv
node cli.mjs tune examples/curve.json > tuned.json
node cli.mjs rom examples/gradient.json > centers.mem
node cli.mjs --help
```

- [操作手册](docs/manual.md) 包括 10 个工程、14 个视图、3 种输入 CSV、参数范围及测量回放。
- [码密度](docs/density.md) 与 [FFT](docs/spectrum.md) 说明采样条件、统计区间和指标定义。
- [验证记录](docs/validation.md) 提供构建、测试、七小时运行、独立 NumPy 复算、Microsoft Edge 检查和发布包复现命令。
- [数字逻辑](docs/rtl.md) 给出时序约定、定点格式、Yosys 有界验证和 ROM 读回流程。

模型包含设定值的集总寄生，未做版图寄生提取，也没有晶体管噪声谱或实测工艺参数。模拟通过率取决于所设误差场，不能用作流片良率预测。


---

[全部项目](https://github.com/7w0nder5)　·　[持续集成](https://github.com/7w0nder5/016-bitforge/actions)
