# Grip Fishing v0.2 · 虹鳟造型依据

晨曦湖采用湖栖、非繁殖期的成年虹鳟（*Oncorhynchus mykiss*）作外形参考。鱼体的轮廓、着色和动作分别实现，见 [trout.js](../src/trout.js) 与 [scene.js](../src/scene.js)。

| 观察部位 | 生物学依据 | 游戏中的表现 |
|---|---|---|
| 体形与体色 | [FAO 物种资料](https://www.fao.org/fishery/docs/CDrom/aquaculture/I1129m/file/en/en_rainbowtrout.htm) 描述了梭形身体、青蓝至橄榄绿色背部、侧线附近的粉红带和银色下半身。湖栖型通常更银亮 | 用多个椭圆截面形成侧扁鱼身，尾柄收窄。银色鳞片随视角反光，保留较淡的粉红带 |
| 口与鳃盖 | [USGS 物种资料](https://nas.er.usgs.gov/queries/factsheet.aspx?speciesid=910) 描述口裂延伸至眼后。[加州鱼类与野生动物部门的成鱼解剖图](https://nrm.dfg.ca.gov/FileHandler.ashx?DocumentID=90864#page=13) 展示了眼、鳃盖、侧线和鳍的位置 | 调整头部与吻端，分别构造下颌、口腔、眼球和鳃盖边缘。下颌围绕铰点轻微开合 |
| 鳍与斑点 | [马里兰州淡水鱼检索表第 27 页](https://dnr.maryland.gov/streams/publications/fishkey_2003_09update_printable.pdf#page=27) 列出了两叶尾鳍的黑斑、脂鳍较暗的边缘和较浅的中心。FAO 也记录了背部、头部和鳍面的斑纹 | 单独构造背鳍、脂鳍、臀鳍、尾鳍及成对的胸鳍、腹鳍。沿尾柄传递弯曲，鳍面与鱼体同步摆动 |

**精度边界**　使用生成的[表面纹理](../assets/trout.png)，按外观设计截面宽度、鳍面弧度、反光和摆尾幅度。尺寸与动作未经标本扫描或运动捕捉校准。起鱼时放大模型便于观察，不代表鱼的实际体长或重量。
