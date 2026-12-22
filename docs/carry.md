# 用进位位置诊断码宽误差

在[进位诊断](https://7w0nder5.github.io/016-bitforge/#carry)中，选择公开图表、当前模型或已导入的直方图。DNL 使用理想 LSB。对每个可用内码 k，计算 k+1 的二进制末尾连续零数 j，归入 Bⱼ。例如 511 到 512 时，低 9 位全部翻转，511 的码宽归入 B9。分组可帮助定位随进位重复的结构，不能单凭它区分电容失配、建立时间、参考源扰动和采样误差。

## 公开测量的二次分析

原作者 Markomo 在 [Raspberry Pi Pico ADC INL/DNL](https://pico-adc.markomo.me/INL-DNL/) 中公布了 DNL 曲线。BitForge 使用网页内嵌 ADC DNL 图的数据，未重新测量硬件，也没有把网页中的图线当成连续采集的输出码。仓库仅保存[分组统计量](../src/pico.mjs)和[提取程序](../tools/pico.py)。

1. 核验原页面字节的 SHA-256、图标识、坐标轴文本、索引顺序。原图有 4,095 个横坐标 0–4094，0 与 4094 的纵坐标不是有限数。保留 4,093 点，不补出缺少的值。
2. 按 12 位码域等宽划成四段。每次留出一段，在其他三段分别计算各进位组的均值，据此预测留出段同组的 DNL。B11 只有一个点，留出后没有训练样本。排除该点，两种预测在同样的 4,092 点上评价。
3. 恒为零的预测与原图之间的 RMS 为 0.36371 LSB。用其他区段进位组均值预测，RMS 为 0.04332 LSB。B9 的平均 DNL 为 +8.55158 LSB。这里的误差是对已发表曲线的预测残差，无法换算成校准后的 ENOB，也没有在另一颗器件上验证。

对一组留出值 y 和训练均值 m，平方误差和等于 Σy² − 2mΣy + n·m²。浏览器用每组每段的数量、和与平方和复算。Python 提取程序逐点独立计算预测残差，测试要求两者 RMS 差小于 10⁻¹²。

## 复现与对照

```sh
node cli.mjs pico
node cli.mjs carry examples/gradient.json
node cli.mjs carry examples/gradient.json examples/counts.csv
node --test tests/advanced.test.mjs
```

`python tools/pico.py` 从原站读取一次公开页面，也可将保存的原始 HTML 路径作为唯一参数。内容摘要改变时程序拒绝覆盖统计量。网页与 CLI 日常使用均离线。对外部直方图，请先按[码密度说明](density.md)核对激励，端点码不参与进位分组。
