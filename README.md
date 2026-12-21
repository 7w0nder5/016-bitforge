# BitForge · 016

**一颗 10 位 ADC 缺了 6 个码，数字校准后还能测出 9.93 位的 ENOB 吗？**

[在线实验台](https://7w0nder5.github.io/016-bitforge/) · [数字校准](https://7w0nder5.github.io/016-bitforge/#fit) · [批次实验](https://7w0nder5.github.io/016-bitforge/#study) · [离线包](https://github.com/7w0nder5/016-bitforge/releases/latest) · [English](README.en.md)

可以。默认仿真中，用 2,048 对已知输入和输出码拟合逐位校正量。对同一条 4,096 点正弦记录，SINAD 从 51.66 dB 升至 61.57 dB，ENOB 从 8.29 升至 **9.93 bit**。切到静态线性，255、508–511 和 767 的输入区间宽度依然是零。这组频谱指标无法证明所有输出码可达。

[![点击版图单元，跟踪 10 次试探和判决](docs/array.png)](https://7w0nder5.github.io/016-bitforge/#gradient)

BitForge 是一个电荷再分配 SAR ADC 实验台。从 3–14 位单位电容阵列出发，跟踪版图偏差、逐位决策、静态线性、直方图和动态频谱。可以把校准结果导出为定点 ROM，接入随附的 [Verilog 控制器与重建模块](docs/rtl.md)。模拟量以理想 LSB 为单位，默认参考电压 2.048 V。所有示例均为仿真。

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

## 运行与复现

解压离线包双击 `BitForge.html`，或直接打开源码里的 [docs/index.html](docs/index.html)。中英文界面均可离线使用。输入文件只在本地处理。命令行用 Node.js 22 或以上版本，无需安装运行时依赖。

```sh
node cli.mjs trace examples/gradient.json 510.3
node cli.mjs calibrate examples/gradient.json
node cli.mjs fft examples/gradient.json
node cli.mjs density examples/gradient.json examples/counts.csv
node cli.mjs tune examples/curve.json > tuned.json
node cli.mjs rom examples/gradient.json > centers.mem
node cli.mjs --help
```

- [操作手册](docs/manual.md) 包括 8 个工程、3 种 CSV、参数范围及测量回放。
- [码密度](docs/density.md) 与 [FFT](docs/spectrum.md) 说明采样条件、统计区间和指标定义。
- [验证记录](docs/validation.md) 提供构建、测试、七小时运行、独立 NumPy 复算、Microsoft Edge 检查和发布包复现命令。
- [数字逻辑](docs/rtl.md) 给出时序约定、定点格式、Yosys 有界验证和 ROM 读回流程。

该行为模型没有寄生提取、晶体管噪声谱或实测工艺参数。模拟通过率取决于所设误差场，不能用作流片良率预测。
