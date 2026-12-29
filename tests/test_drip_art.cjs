const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));

function loadCardArt(globals = {}) {
  const vmContext = vm.createContext({ BEAN_ASSETS: { flavor: [] }, ...globals });
  for (const file of ["data", "card-custom"]) vm.runInContext(read(file), vmContext);
  const evaluate = (source) => vm.runInContext(source, vmContext);
  const drip = evaluate('drinkTemplateOf("drip")');
  return { ...vmContext, evaluate, drip, assets: vmContext.cardAssetsFor(drip) };
}

test("滴滤及其自定义卡使用确认后的装饰边界，杯型和其他卡型沿用原尺寸", () => {
  const { evaluate, assets } = loadCardArt();
  assert.deepEqual(plain(assets.decoration.map((item) => item.box)), [
    [100, 288, 573, 197], [60, 245, 310, 274], [391, 305, 340, 235],
  ]);
  assert.deepEqual(plain(assets.decoration.map((item) => item.edge)), [1042, 783, 1119]);
  assert.deepEqual(plain(assets.cup[0].box), [300, 141, 222, 371]);
  assert.deepEqual(plain(evaluate('cardAssetsFor(drinkTemplateOf("espresso")).decoration[0].box')), [103, 330, 563, 209]);
  assert.deepEqual(plain(evaluate(`
    cardAssetsFor({ ...drinkTemplateOf("drip"), key: "custom-test", cardType: "drip" }).decoration
  `)), plain(assets.decoration));
});

test("沿用保存的拖动坐标，贴边时按新装饰的透明边界限位", () => {
  const { drip, assets, resolveCardSelection } = loadCardArt();
  const resolve = (decoration, offset) => plain(resolveCardSelection(drip, {
    cup: "drip-c", decoration, positions: { cup: [10, 20], decoration: offset },
  }, assets).selection);
  assert.deepEqual(resolve("drip-decor-a", [31, 15]).positions, { cup: [10, 20], decoration: [31, 15], flavor: [181, 204] });
  assert.deepEqual(resolve("drip-decor-b", [-65, -25]).positions.decoration, [-44, -25]);
  assert.deepEqual(resolve("drip-decor-c", [65, 65]).positions.decoration, [21, 65]);
});

test("分片合成按确认参数绘制，旧请求和失败请求可安全退出", async () => {
  const loading = new Map();
  const draws = [];
  const { assets, applyCardArtSource, cardArtSource } = loadCardArt({
    Image: class {
      decode() {
        return new Promise((resolve, reject) => loading.set(this.src, { resolve, reject }));
      }
    },
    document: {
      createElement() {
        return {
          getContext: () => ({ drawImage: (image, ...coords) => draws.push([image.src, ...coords]) }),
          toDataURL: () => "data:image/png;base64," + draws.length,
        };
      },
    },
  });
  const [a, b, c] = assets.decoration;
  const element = {};
  const painted = [];
  const paint = (source) => painted.push(source);
  applyCardArtSource(element, a, paint);
  const sourceA = cardArtSource(a);
  applyCardArtSource(element, b, paint);
  const sourceB = cardArtSource(b);
  loading.get(a.src).resolve();
  await sourceA;
  assert.deepEqual(painted, [null, null]);
  loading.get(b.src).resolve();
  await sourceB;
  assert.deepEqual(painted, [null, null, "data:image/png;base64,3"]);
  assert.equal(cardArtSource(b), "data:image/png;base64,3");
  const near = (numbers) => numbers.map((number) => Number(number.toFixed(6)));
  const coordinates = () => draws.map(([source, ...args]) => [source, ...near(args)]);
  assert.deepEqual(coordinates(), [
    [a.src, 0, 0, 384, 1024, 59.904, 116.736, 268.8, 716.8],
    [a.src, 384, 0, 384, 1024, 443.904, 116.736, 268.8, 716.8],
    [b.src, 0, 0, 768, 1024, -7.68, 213.743616, 445.44, 593.92],
  ]);
  const failed = cardArtSource(c);
  loading.get(c.src).reject(new Error("resource unavailable"));
  await assert.rejects(failed);
  const retry = cardArtSource(c);
  assert.notEqual(retry, failed);
  applyCardArtSource(element, assets.cup[1], paint);
  loading.get(c.src).resolve();
  await retry;
  assert.equal(painted.at(-1), assets.cup[1].src);
  assert.deepEqual(coordinates().at(-1), [c.src, 0, 0, 768, 1024, 360.96, 266.6496, 399.36, 532.48]);
});

test("静态滴滤封面共用默认装饰、杯型和原色纸位置，延迟绘制不覆盖其他饮品", async () => {
  let canvases = 0;
  const draws = [];
  const { applyDripStaticCover, evaluate } = loadCardArt({
    Image: class {
      async decode() {
        [this.naturalWidth, this.naturalHeight] = this.src.endsWith(".jpg") ? [1068, 640] : [768, 1024];
      }
    },
    document: {
      createElement() {
        canvases++;
        return {
          getContext: () => ({
            fillRect: (...area) => draws.push(area),
            drawImage: (image, ...coords) => draws.push([image.src, ...coords]),
          }),
          toDataURL: (type) => `data:${type};base64,cache`,
        };
      },
    },
  });
  const image = () => ({
    removeAttribute(name) { delete this[name]; },
    hasAttribute(name) { return Object.hasOwn(this, name); },
  });
  const recent = image(), completed = image(), type = image();
  applyDripStaticCover(recent);
  applyDripStaticCover(completed);
  completed.src = "assets/cover_latte.jpg";
  const cover = await evaluate("dripStaticCover");
  applyDripStaticCover(type);
  assert.equal(canvases, 2);
  assert.equal(recent.src, type.src);
  assert.equal(type.src, cover);
  assert.equal(completed.src, "assets/cover_latte.jpg");
  assert.deepEqual(draws[2], [0, 0, 768, 1024]);
  assert.equal(draws[3][0], "assets/layer/block_americano.jpg");
  assert.deepEqual(draws[3].slice(-4), [15, 481, 738, 507]);
  assert.deepEqual(draws.slice(-2), [["assets/layer/cup_drip_a.png", 0, 0], ["data:image/png;base64,cache", 0, 0]]);
});
