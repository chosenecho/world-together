export const OrickNetwork = (() => {
  "use strict";

  const starts = new Map([
    ["redwood", [33399476, 50000400128346]],
    ["prairie", [33477413, 50000400087122]],
    ["skunk", [33477413, 50000400257759]],
  ]);
  const outlet = 50000400115782;
  const terminal = 50000400011507;
  const roads = new Map([
    [33399476, ["917d4d14-1a3f-4d69-aa83-b214fb07e60b", "1104991889754",
      "2016 October MAFTIGER", "U.S. Department of Commerce, U.S. Census Bureau, Geography Division"]],
    [33477413, ["{51D162ED-DB17-4C78-8138-A03C0BD7528D}", "{5B644674-0377-4F78-9427-AC56963A5B3E}",
      "NPS Roads 08/2024", "National Park Service"]],
  ]);

  // Source attributes keyed by feature ID. Traversal still follows the input network.
  const redwood = ["00265348", "Redwood Creek"];
  const prairie = ["00231024", "Prairie Creek"];
  const skunk = ["00233201", "Skunk Cabbage Creek"];
  const coast = [null, null];
  const features = new Map([
    [50000400001420, ["113300931", 1329769895000, 50000400000736, 50000400163016, 50000400044416, 50000400042288, "18010102000370", prairie, 46006]],
    [50000400087122, ["113300887", 1329769696000, 50000400047182, 50000400000736, 50000400045379, 50000400044416, "18010102000371", prairie, 46006]],
    [50000400128346, ["113301045", 1329769860000, 50000400069529, 50000400116294, 50000400011594, 50000400011550, "18010102000303", redwood, 55800]],
    [50000400213672, ["113300975", 1502323200000, 50000400115782, 50000400092531, 50000400000371, 50000400000370, "18010102000301", coast, 56600]],
    [50000400214683, ["113301057", 1329769899000, 50000400116293, 50000400115782, 50000400011507, 50000400000371, "18010102000302", redwood, 55800]],
    [50000400214684, ["113301055", 1329769899000, 50000400116294, 50000400116293, 50000400011550, 50000400011507, "18010102000302", redwood, 55800]],
    [50000400256333, ["113300977", 1329769796000, 50000400138760, 50000400115782, 50000400000372, 50000400000371, "18010102000379", coast, 56600]],
    [50000400257759, ["113300889", 1329769641000, 50000400139447, 50000400000736, 50000400128098, 50000400044416, "18010102000729", skunk, 46006]],
    [50000400300757, ["113301043", 1329769895000, 50000400163016, 50000400069529, 50000400042288, 50000400011594, "18010102000370", prairie, 55800]],
  ]);

  function check(condition, reason) {
    if (!condition) throw new Error(reason);
  }

  const positive = n => Number.isSafeInteger(n) && n > 0;
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const copy = p => [p[0], p[1]];

  function index(rows, key, edition) {
    const result = new Map();
    const permanent = new Set();
    for (const row of rows) {
      const id = row[key];
      check(positive(id) && !result.has(id) && typeof row.permanent_identifier === "string" &&
        row.permanent_identifier && !permanent.has(row.permanent_identifier), "记录编号缺失或重复");
      check(!("edition" in row) || row.edition === edition, "记录版本冲突");
      check(Array.isArray(row.path) && row.path.length >= 2, id + " 缺少折线");
      const points = new Set();
      for (const p of row.path) {
        check(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
          p[0] > -124.12 && p[0] < -124.03 && p[1] > 41.20 && p[1] < 41.35 &&
          !points.has(String(p)), id + " 坐标异常或重复");
        points.add(String(p));
      }
      permanent.add(row.permanent_identifier);
      result.set(id, row);
    }
    return result;
  }

  function verifyRoad(r) {
    const [uuid, source, description, origin] = roads.get(r.objectid);
    check(r.permanent_identifier === uuid && r.source_featureid === source &&
      r.source_datadesc === description && r.source_originator === origin &&
      r.loaddate === 1748445552000 && r.us_route === "101" &&
      r.stco_fipscode === "06023" && r.name === "Redwood Hwy", "公路身份或版本不符");
  }

  function verifyWater(w) {
    const id = w.nhdplusid;
    check(features.has(id), id + " 不在已核对的水系记录中");
    const [permanent, date, from, to, sequence, down, reach, [gnis, name], code] = features.get(id);
    check(w.permanent_identifier === permanent && w.fdate === date && w.vpuid === "1801" &&
      w.fromnode === from && w.hydroseq === sequence &&
      w.reachcode === reach && w.gnis_id === gnis && w.gnis_name === name &&
      w.fcode === code && w.ftype === Math.floor(code / 100), id + " 水系身份或版本不符");
    check(w.flowdir === 1 && w.divergence === 0 && w.dnminorhyd === 0 &&
      w.dndraincou === 1 && positive(w.dnhydroseq),
      id + " 流向、分支或下游序号异常");
    check(w.dnhydroseq < w.hydroseq, id + " 下游序号未严格递减");
    check(w.tonode === to, id + " 终止节点与原始记录不符");
    check(w.dnhydroseq === down, id + " 下游序号与原始记录不符");
    check(w.terminalpa === (code === 56600 ? 50000400000001 : terminal) &&
      w.terminalfl === Number(w.hydroseq === terminal), id + " 终点标记冲突");
  }

  // These three crossings are strictly inside both elementary line segments.
  // Reject endpoint contacts and collinear overlaps instead of snapping.
  function intersect(water, road) {
    let hit;
    for (let i = 1; i < water.length; i++) {
      const [x, y] = water[i - 1];
      const dx = water[i][0] - x, dy = water[i][1] - y;
      for (let j = 1; j < road.length; j++) {
        const [a, b] = road[j - 1];
        const ex = road[j][0] - a, ey = road[j][1] - b;
        if (Math.max(x, water[i][0]) < Math.min(a, road[j][0]) ||
            Math.min(x, water[i][0]) > Math.max(a, road[j][0]) ||
            Math.max(y, water[i][1]) < Math.min(b, road[j][1]) ||
            Math.min(y, water[i][1]) > Math.max(b, road[j][1])) continue;
        const det = dx * ey - dy * ex;
        const tNum = (a - x) * ey - (b - y) * ex;
        const uNum = (a - x) * dy - (b - y) * dx;
        if (!det) {
          check(uNum !== 0, "路水线重叠");
          continue;
        }
        const t = tNum / det, u = uNum / det;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        check(!hit && t > 0 && t < 1 && u > 0 && u < 1, "路水交点不唯一或位于端点");
        hit = { crossing: [x + dx * t, y + dy * t], next: i };
      }
    }
    check(hit, "指定路水线没有交点");
    return hit;
  }

  function walk(data, start) {
    check(starts.has(start), "未知起点");
    check(data?.edition === "orick-2026-12-31" && Array.isArray(data.water) &&
      Array.isArray(data.roads), "样区版本或图层不符");
    const [roadId, riverId] = starts.get(start);
    const road = index(data.roads, "objectid", data.edition).get(roadId);
    const water = index(data.water, "nhdplusid", data.edition);
    let current = water.get(riverId);
    check(road && current, "缺少指定公路或水道");
    verifyRoad(road);
    const nodes = new Map(), sequences = new Set();
    function tie(node, point) {
      check(positive(node) && (!nodes.has(node) || same(nodes.get(node), point)),
        "节点缺失或连接处坐标冲突 " + node);
      nodes.set(node, point);
    }
    for (const w of water.values()) {
      check(positive(w.hydroseq) && !sequences.has(w.hydroseq), "水系序号缺失或重复");
      sequences.add(w.hydroseq);
      tie(w.fromnode, w.path[0]);
      tie(w.tonode, w.path.at(-1));
    }
    const { crossing, next } = intersect(current.path, road.path);
    const segments = [], visited = new Set();
    while (true) {
      verifyWater(current);
      const { nhdplusid: id, path, tonode: node } = current;
      check(current.ftype !== 566 && !visited.has(id), id + " 遇到海岸线或回环");
      visited.add(id);
      segments.push({ id, path: segments.length ? path.map(copy) :
        [copy(crossing), ...path.slice(next).map(copy)] });
      const outgoing = data.water.filter(w => w.fromnode === node);
      check(outgoing.length === 1 && outgoing[0].hydroseq === current.dnhydroseq,
        node + " 下游缺段、分叉或序号不符");
      const downstream = outgoing[0];
      if (current.terminalfl === 1) {
        const incoming = data.water.filter(w => w.tonode === node && w !== current);
        check(node === outlet && incoming.length === 1 && incoming[0].ftype === 566 &&
          downstream.ftype === 566 && incoming[0].dnhydroseq === downstream.hydroseq,
          "终点缺少两侧海岸共用节点依据");
        verifyWater(incoming[0]);
        verifyWater(downstream);
        return { ok: true, start, crossing, segments, mouth: copy(path.at(-1)), node };
      }
      current = downstream;
    }
  }

  function trace(data, start) {
    try {
      return walk(data, start);
    } catch (error) {
      return { ok: false, reason: error instanceof TypeError ? "资料格式异常" : error.message };
    }
  }
  return Object.freeze({ trace });
})();
