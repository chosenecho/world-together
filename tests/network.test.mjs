import test from "node:test";
import assert from "node:assert/strict";
import {OrickData as original} from "../src/source.js";
import {OrickNetwork} from "../src/network.js";


const { trace } = OrickNetwork;
const main = 50000400128346, middle = 50000400214684, last = 50000400214683;
const north = 50000400256333, south = 50000400213672;
const prairie = 50000400087122, skunk = 50000400257759;
const shared = [50000400001420, 50000400300757, main, middle, last];
const water = (d, id) => d.water.find(w => w.nhdplusid === id);
const road = (d, id = 33399476) => d.roads.find(r => r.objectid === id);

function containingEdge(path, [x, y]) {
  // Independent point-to-line distance and projection, in local degrees.
  const hits = [];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = path[i - 1];
    const dx = path[i][0] - a, dy = path[i][1] - b;
    const length = Math.hypot(dx, dy);
    const along = ((x - a) * dx + (y - b) * dy) / length;
    const distance = Math.abs((x - a) * dy - (y - b) * dx) / length;
    if (distance < 1e-11 && along > 0 && along < length) hits.push(i);
  }
  assert.equal(hits.length, 1);
  return hits[0];
}

for (const [start, roadId, ids] of [
  ["redwood", 33399476, [main, middle, last]],
  ["prairie", 33477413, [prairie, ...shared]],
  ["skunk", 33477413, [skunk, ...shared]],
]) {
  test(start + " 从唯一交点裁切，按流向止于两岸共用节点", () => {
    const data = structuredClone(original);
    const result = trace(data, start);
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.start, start);
    assert.deepEqual(result.segments.map(s => s.id), ids);
    containingEdge(road(data, roadId).path, result.crossing);
    const first = water(data, ids[0]).path;
    const next = containingEdge(first, result.crossing);
    assert.deepEqual(result.segments[0].path, [result.crossing, ...first.slice(next)]);
    for (let i = 1; i < ids.length; i++) {
      assert.deepEqual(result.segments[i].path, water(data, ids[i]).path);
      assert.deepEqual(result.segments[i - 1].path.at(-1), result.segments[i].path[0]);
    }
    assert.equal(result.node, 50000400115782);
    assert.deepEqual(result.mouth, water(data, last).path.at(-1));
    assert.deepEqual(result.mouth, water(data, north).path.at(-1));
    assert.deepEqual(result.mouth, water(data, south).path[0]);
    const reversed = structuredClone(data);
    reversed.water.reverse();
    reversed.roads.reverse();
    assert.deepEqual(trace(reversed, start), result);
    result.crossing[0] = 0;
    result.mouth[1] = 0;
    for (const segment of result.segments) for (const p of segment.path) p[0] = 0;
    assert.deepEqual(data, original);
  });

  test(start + " 拒绝主河首段同步改节点、末点和下游序号跳过中段", () => {
    const data = structuredClone(original);
    const first = water(data, main), target = water(data, last);
    first.tonode = target.fromnode;
    first.path[first.path.length - 1] = [...target.path[0]];
    first.dnhydroseq = target.hydroseq;
    assert.equal(rejects(data, start), main + " 终止节点与原始记录不符");
  });
}

function rejects(data, start) {
  const before = structuredClone(data);
  const result = trace(data, start);
  assert.equal(result.ok, false);
  assert.equal(typeof result.reason, "string");
  assert.ok(result.reason.trim());
  assert.deepEqual(Object.keys(result).sort(), ["ok", "reason"]);
  assert.deepEqual(data, before);
  return result.reason;
}

test("中段回指首段时，下游序号未严格递减，在重访前拒绝回环", () => {
  const data = structuredClone(original);
  const m = water(data, middle), first = water(data, main);
  m.tonode = first.fromnode;
  m.path[m.path.length - 1] = [...first.path[0]];
  m.dnhydroseq = first.hydroseq;
  assert.equal(rejects(data, "redwood"), middle + " 下游序号未严格递减");
});

test("下游序号仍递减时也须与原始记录一致", () => {
  const data = structuredClone(original);
  water(data, main).dnhydroseq = water(data, last).hydroseq;
  assert.equal(rejects(data, "redwood"), main + " 下游序号与原始记录不符");
});

test("拒绝未知起点和残缺输入", () => {
  assert.ok(Object.isFrozen(OrickNetwork));
  for (const key of ["toString", "__proto__", "", null, undefined]) rejects(original, key);
  for (const data of [null, {}, { ...original, roads: null }, { ...original, water: [null] }])
    rejects(data, "redwood");
});

const remove = id => d => { d.water = d.water.filter(w => w.nhdplusid !== id); };
const change = (id, fields) => d => Object.assign(water(d, id), fields);
for (const [label, mutate, start = "redwood"] of [
  ["异版样区", d => { d.edition += "-other"; }],
  ["单条混版", change(middle, { edition: "other" })],
  ["水系日期", change(last, { fdate: 1 })],
  ["公路日期", d => { road(d).loaddate++; }],
  ["公路来源", d => { road(d, 33477413).source_featureid = "other"; }, "prairie"],
  ["非 101", d => { road(d).us_route = "1"; }],
  ["公路记录缺失", d => { road(d).objectid++; }],
  ["水系重号", d => d.water.push(structuredClone(water(d, main)))],
  ["公路重号", d => d.roads.push(structuredClone(road(d)))],
  ["序号重号", d => { water(d, skunk).hydroseq = water(d, prairie).hydroseq; }],
  ["名称错位", change(skunk, { gnis_name: "Prairie Creek" }), "skunk"],
  ["辅助线身份", change(middle, { fcode: 46006, ftype: 460 })],
  ["水系标识替换", change(middle, { permanent_identifier: "other" })],
  ["无效坐标", d => { water(d, middle).path[2][1] = NaN; }],
  ["颠倒经纬度", d => { road(d).path[1].reverse(); }],
  ["折线退化", d => { road(d).path.length = 1; }],
  ["无交点不吸附", d => { road(d).path = road(d).path.slice(0, 2).map(([x,y]) => [x, y + 0.04]); }],
  ["重叠", d => { road(d).path = water(d, main).path.slice(0, 2); }],
  ["两个交点", d => {
    road(d).path = [[-124.06, 41.28], [-124.06, 41.30], [-124.061, 41.28]];
  }],
  ["支流缺段", remove(50000400001420), "prairie"],
  ["主河缺段", remove(middle)],
  ["仅坐标相接", change(middle, { fromnode: 123 })],
  ["连接两侧同步改号", d => {
    water(d, main).tonode = water(d, middle).fromnode = 123;
  }],
  ["上下游同步替换序号", d => {
    water(d, main).dnhydroseq = water(d, middle).hydroseq = 50000400011551;
  }],
  ["仅节点相接", d => { water(d, middle).path[0][0] += 1e-8; }],
  ["反向流", change(main, { flowdir: 2 })],
  ["折线逆向", d => water(d, middle).path.reverse()],
  ["分支标志", change(main, { divergence: 1 })],
  ["下游数冲突", change(main, { dndraincou: 2 })],
  ["次要下游", change(main, { dnminorhyd: 42 })],
  ["实际分叉", d => {
    const branch = water(d, 50000400001166);
    branch.fromnode = water(d, main).tonode;
    branch.path[0] = [...water(d, main).path.at(-1)];
  }],
  ["提前终止", change(main, { terminalfl: 1 })],
  ["缺终点标志", change(last, { terminalfl: 0 })],
  ["终点归属冲突", change(last, { terminalpa: 1 })],
  ["北岸缺失", remove(north)],
  ["南岸缺失", remove(south)],
  ["海岸同坐标异节点", change(north, { tonode: 123 })],
  ["海岸同节点异坐标", d => { water(d, south).path[0][1] += 1e-9; }],
  ["海岸下游冲突", change(north, { dnhydroseq: 1 })],
  ["海岸外侧序号冲突", change(south, { dnhydroseq: 1 })],
  ["海岸类型冲突", change(south, { fcode: 55800 })],
  ["海岸流向不明", change(north, { flowdir: 0 })],
]) {
  test(label + " 时不报告河口", () => {
    const data = structuredClone(original);
    mutate(data);
    rejects(data, start);
  });
}
