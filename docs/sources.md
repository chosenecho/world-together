# 样区与许可

两组公有领域矢量可本地存储、展示、分发、计算及经使用者授权提供必要事实给会话模型。软件许可不改变原资料权利。两组坐标均为经纬度，采集日期未知，无影像。随包摘录在 src/source.js 和 src/river.js。

## 奥里克

## 能确定到哪里

- [USGS 的现场记录](https://www.usgs.gov/media/images/redwood-creek-orick-streamgage-11482500-photo-travis-apo)把 101 号公路桥与 Redwood Creek 的测量断面联系起来。图上用公路线与同名水系线的唯一交点表示桥区。测站 [11482500](https://api.water.usgs.gov/nldi/linked-data/nwissite/USGS-11482500) 另有坐标，距图中交点约 1.4 千米，不能拿测站点充当桥位。另两处只称路水交点，不推断桥名或结构。
- [NPS 的流域说明，第 13 页](https://irma.nps.gov/DataStore/DownloadFile/582002#page=13)将奥里克以西的河口与太平洋联系起来。末段有终点标志，同时与两条海岸线共用节点 50000400115782，坐标也相同。在这里结束，不沿海岸线继续漂。
- [USGS 的历史研究，第 18 页](https://pubs.usgs.gov/of/1981/0143/report.pdf#page=18)记载低水期沙坝可能封住河口。这是描述过的现象。本页没有当天水位、潮汐或沙坝开口资料，不能由网络连接推断一片叶子今天是否能漂进海里。
- [水系代码定义](https://www.usgs.gov/ngp-standards-and-specifications/national-hydrography-dataset-nhd-data-dictionary-feature-domains)中 55800 表示水域内概括流向的辅助线，46006 表示常流河段，56600 为海岸线。辅助线不能表示实际水流轨迹，海岸线也可能包含划分内海与外海的虚拟线。按[水系网络指南](https://pubs.usgs.gov/publication/sir20255031/full)核对上下游节点和序号。图上长度、交点和比例尺是局部近似，不能用于测绘、定位和通航。

## 数据与复核

[USGS The National Map 使用条件](https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map)明确服务与数据属公有领域。Map services and data available from U.S. Geological Survey, National Geospatial Program. 路线资料另注明 U.S. Census Bureau 与 National Park Service。只摘录必要的矢量及属性，未复制照片或报告图文。资料时间、取样时间与观测日期分开。

1. 2026-12-31 UTC 获取 [NHDPlus HR 网络水系](https://hydro.nationalmap.gov/arcgis/rest/services/NHDPlus_HR/MapServer/3)，服务标注 2022 年 10 月更新。采样框为西经 124.097 至 124.040、北纬 41.273 至 41.309。对 [TNM 公路](https://carto.nationalmap.gov/arcgis/rest/services/transportation/MapServer/30) 取西经 124.072 至 124.042、北纬 41.279 至 41.312，限 101 号。两层以外包框相交取整条记录，输入输出均用 EPSG:4326，按经度、纬度排列。
2. 在 22 条水系线、16 条公路线中逐段求交，保留三个交叉处、通向河口的连续水系、两侧海岸线以及相关背景线。起点限指定水道与道路记录的唯一相交，禁止按最近距离吸附。两支在节点 50000400000736 汇合，再在 50000400069529 汇入主河。桥区以下还需走过三段主河。与原有科罗拉多河样区相互独立，P115 仍然是资料边界。
3. 核对方向、节点、下游序号、连接处坐标、分支数和终点依据。版本或记录冲突时停止。辅助线、实测水况和用户当前位置不得混用。三个入口只代表本摘录中的三个起点，不能据此判定道路上所有桥、全部分流或真实通水状况。

## 科罗拉多河

- [Natural Earth 使用条款](https://www.naturalearthdata.com/about/terms-of-use/)声明其矢量数据为公有领域，允许修改与再分发。Made with Natural Earth. 仅收录 [原始 GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_rivers_lake_centerlines.geojson) 中一条线的一部分。原文件 SHA-256 为 bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a。按 0 起算，取 features[248]，核对属性 Colorado、163River、River，再取 geometry.coordinates[2].slice(15,116)。river.js 保留原顺序与经纬度，未连接其他线。P015 至 P115 是顶点索引，非里程。上游源文件可能更新，以校验值识别本次快照。
- [NPS 大峡谷基本信息](https://www.nps.gov/grca/planyourvisit/basicinfo.htm)确认纳瓦霍桥跨科罗拉多河，位于 Lees Ferry 下游。[NPS 管理文件](https://home.nps.gov/grca/learn/management/upload/grca-supt-compendium.pdf#page=16)给出桥所在河程 4.5 英里。[NPS Nankoweap](https://home.nps.gov/media/video/view.htm?id=975413C8-155D-451F-6792392F60B6F3C2)说明下游约 52 英里，[NPS 河流管理计划](https://home.nps.gov/grca/learn/management/upload/CRMPIF_s.pdf#page=8)列出 Phantom Ranch 约 88 英里及向西延伸的河程。仅采用事实，不复制其图文或视频。按这些地标的上下游次序解释同一条连续主河线。箭头是区域方向推定，资料不含逐段实测流向。P015 仅用于展示桥所在区域，不能认定桥恰在该顶点。
- 局部等距圆柱近似，中心每度东西按 111320 × cos(纬度) 米，南北按 111000 米。标尺按 CSS 像素计算。概化比例尺 1:1000 万，放大不会产生新细节。网格、描边与选点名称为阅读辅助，无高程、岸宽或影像含义。样区末点仅为裁切位置。