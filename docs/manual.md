# 操作手册

打开单文件应用。左侧选择工程，小屏幕点「参数设置」。输入数字后按回车或移开焦点应用。点击「导出工程」保存当前参数。工程不包含外部 CSV、当前视图、游标和语言。换工程或修改参数会清除外部记录，切换 FFT 窗会保留记录。外部数据与默认示例均在浏览器内存处理。

## 实验入口

| 地址片段 | 工程文件 | 动手步骤 |
| --- | --- | --- |
| `#gradient` | gradient.json | 选中电容，用方向键探查。切换到镜像布局，再看最高位阈值 |
| `#curve` | curve.json | 点击热图的一格预览，比较当前值与最优值。应用后到静态线性查看阈值 |
| `#woven` | woven.json | 查看交织电容的位置，把二次系数改为 0 |
| `#ideal` | ideal.json | 改分辨率，检查 DNL、INL 和原始重建 RMS |
| `#slow` | slow.json | 将残留系数从 0.004 改到 0，观察缺码数 |
| `#sparse` | sparse.json | 把样本量从 4,096 增至 262,144，对照零命中与缺码 |
| `#ideal/phases` | ideal.json | 对照 1,376 与 1,377 周期，再把起相改为 0.1° |
| `#gradient/phases` | gradient.json | 换频后仍为空的 6 个码，在静态线性页逐个检查 |
| `#leak` | leak.json | 保持 173.33 个周期，比较矩形、Hann 和 Blackman–Harris 窗 |
| `#noise` | noise.json | 先把抖动归零，再把比较噪声归零，比较 SINAD |
| `#recover` | recover.json | 查看限制码，下载初次验收记录，再用两次补测收窄评分区间 |
| `#ambiguous` | ambiguous.json | 核对补测后仍跨越 0.75 LSB 的上下界 |

其他入口 `#array`、`#static`、`#density`、`#phases`、`#fit`、`#fft`、`#trim`、`#probe`、`#carry`、`#sweep`、`#fixed`、`#layout`、`#study` 打开对应视图。新开页面默认使用 gradient 参数。

在[相干采样](density.md)中，点数、周期数和起相只对当前实验生效。用面板右上角的 JSON 保存采样结果和工程，换工程后这三项恢复默认值。采样率取自动态频谱页。正弦中心和峰峰值取自码密度页，选择随机相位正弦后可以修改。表中的“误用独立筛查”用于演示错误的统计假设，不作为验收依据。

- [RC 瞬态](rc.md)入口为 `#rc`。工程参数中的标量残留在此页由多节点响应替代，另行导出瞬态设置。
- [逐片验收](probing.md)可以导入单一档位的参考源记录，导出下一批电压点，并追加读数。
- [进位诊断](carry.md)默认回放公开图表的分组统计量。选择模型或导入的计数结果可对照当前工程。
- [噪声扫描](aperture.md)将长度限制在 4,096 点以内，改用相干频率和矩形窗。每点重复 6 次，使用当前仿真模型的训练结果。
- [定点 RTL](fixed.md)的系数和误差随工程或外部配对改变。时序图来自固定的 gradient 仿真实录。
- [版图优化](placement.md)单独使用 10 位、32 × 32 阵列。批次实验也使用固定数据，`#budget`、`#retest` 和 `#bias` 分别打开量测预算、选择性补测和误差界失效。可加载具体样本继续实验。

## 文件约定

工程严格采用 `examples/gradient.json` 的结构，所有字段必填。数值均为有限 JSON 数字。N 为位数，M = 2ᴺ。1 LSB = vref / M 伏。Cᵤ 是标称单位电容。

| 字段 | 范围、单位或含义 |
| --- | --- |
| format、vref | `bitforge.v1`，0.01–100 V |
| die.bits、die.layout | 3–14 整数，`packed`、`mirror`、`woven` |
| die.sigma、die.slope、die.bow | 单元 σ 0–8%，纵向系数和二次系数均为 −10% 至 10% |
| die.seed、test.seed | 0 至 4294967295 整数。后者加 1、2、3 并按 32 位回绕，依次用于回归训练、验证和 FFT |
| die.trim | 由高位到低位的 N 项数组，每项 ±16 Cᵤ 以内。实际组电容必须落在 [0.01, 2M] Cᵤ |
| die.offset、die.memory | 阈值失调 ±M LSB，残留比例 [0,1) |
| test.kind、test.samples | `uniform` 或 `sine`，64–4194304 整数 |
| test.centerPct、test.spanPct | 正弦中心 0–100% 和峰峰值 100–400%，上下峰必须严格跨过两端。均匀模式保留这两个设置 |
| fft.length、fft.sampleRate | 64–65536 的 2 次幂，1 至 10¹⁰ Hz |
| fft.cycles、fft.amplitudePct | 1 至 length/2 − 1 个周期，可带小数。峰峰幅度为量程的 0.01–100% |
| fft.noise、fft.jitterPs | 每次比较的高斯噪声标准差 0–100 LSB、每次采样的时间抖动标准差 0 至 10⁸ ps |
| fft.window | `rectangular`、`hann`、`blackmanHarris92` |
| probe.fraction、probe.budget | 参考源在 N 位之外附加 0–8 位，允许完整扫描的修调档位数为 1–12。均为整数 |
| probe.epsilon、probe.limit | 输入绝对误差上限 0–1 LSB，静态线性评分限值 0–100 LSB |

噪声和抖动旋钮只影响动态仿真。直方图、校准训练和静态模型使用无噪声阈值。静态结果包括两端码。重建中心采用浮点 LSB。每个控制器周期的电容试探记录可以单独导出。

## 实测回放

用 UTF-8 CSV，单一表头，逗号分隔，无引号、空行或额外列。最大 8 MiB。`code,inputLsb` 最多 400,000 行数据，其他两种表头最多 65,536 行。码为无符号十进制整数 [0,M−1]。示例位于 `examples/`，均由 gradient 工程模拟生成。

| 文件 | 精确表头 | 步骤 |
| --- | --- | --- |
| counts.csv | `code,count` | 在「码密度」设置位宽和激励，再导入。按 0 至 M−1 连续列出每个码，零计数也要保留。单码最多 4294967295 次 |
| pairs.csv | `code,inputLsb` | 在「数字校准」导入。已知输入按伏特值乘 M 再除 vref，限 0 到 M。前一半训练，后一半验证。奇数记录多出的一行用于验证 |
| codes.csv | `code` | 在「动态频谱」设定位宽、采样率、长度和周期数，保持采样顺序，行数必须等于 FFT 长度 |
| 验收记录 | `code,inputLsb` | 在「逐片验收」先设置位宽、参考电压、误差界和线性限值。每行为一次转换和对应的设定输入，所有行用于约束同一档位 |

外部配对两段都要求位特征矩阵满列秩，输入跨度至少为 0.8M，码跨度至少为 0.8(M−1)。这是本工具的验收门槛。它无法保证激励准确、样本独立或所有局部区域得到充分覆盖。两段各自扫过全量程后按顺序拼接，避免把一次上升斜坡直接对半分。先配置频谱参数，再导入校准配对和连续码流，可将回归系数用于同一器件的外部频谱。

导入计数后显示的顶部指标仍来自模拟阵列，外部直方图估计单独标注。外部计数反演的查找表若在模拟阵列验证，只能说明和当前模型的相容性。导入外部配对表后，导出 LUT、ROM 和频谱回放改用外部模型。工程 JSON 不绑定仪器标识，配对关系由操作者维护。

## 命令行

```sh
node cli.mjs summary examples/gradient.json
node cli.mjs static-csv examples/slow.json > transfer.csv
node cli.mjs density examples/gradient.json examples/counts.csv
node cli.mjs fit examples/gradient.json examples/pairs.csv > fit.json
node cli.mjs fft examples/gradient.json examples/codes.csv
node cli.mjs grid examples/curve.json > grid.json
node cli.mjs study > study.json
```

用支持 UTF-8 重定向的终端保存输出。命令行对外部码流只给出原始指标。网页支持加载外部配对后联动分析。JSON 中没有有限值的比值使用字符串表示，频谱 CSV 中相应单元留空。
