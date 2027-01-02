# メカロボの見た目と色の仕組み（コアフォレストから残した部品）

コアフォレストは開発中止（2027-01-02）。ロボのデザインと色の仕組みは、次のゲームで使えるように部品として残す。

## ファイル（公開の置き場にもある）

| ファイル | 中身 |
|---|---|
| `lib/mecha.js` | メカロボを組み立てる部品（Three.js r128）。他のファイルに頼らず単独で動く |
| `lib/mecha-lab.js` | 研究所ふうの建物と設備。`mecha.js` の後に読み込む |
| `lib/mecha-gallery.html` | 見本帳。色・ぬり方・組み合わせをその場で見られる |
| `archive/core-forest.html` | 中止したゲーム本体（目録には出さない） |

見本帳: https://centraleden.github.io/minigames/lib/mecha-gallery.html
（上のボタンで「見た目」「色」「ぬり方」「拠点12体」などを切りかえ）

## ロボの形

- 頭・胴・脚・背中・しっぽの5か所に、ウサギ（r）・イヌ（d）・トリ（b）の部品をはめる。★1〜4で装甲や縁どりが増える。
- 1体＝スキン付きメッシュ1つ＋縁取り1つ（描画2回）。骨で頭・あご・耳・脚・羽・しっぽが動く。
- 見た目はトゥーン3段＋リムライト＋縁取り。

## 色の仕組み

- **1体に1つの色（その子の色）**。どの動物の部品をつけても同じ塗り分け（主・副・明るい差し色・骨組み・光）で塗るので、部品を混ぜても色がばらつかない。動物らしさは形だけで出す。
- 色の組 **53種** × ぬり方 **6種**（きほん・ベスト・てあし・はんてん・ツートン・おめん）。
- 見分けにくい組み合わせを OKLab の色の差で除いて、**179種の見た目**。
- `MECHA.pickLook(使用中の見た目, seed)` で、使用中のどれともいちばん離れた見た目を選ぶ。拠点に何体いても同じ見た目が出にくい。

## 使い方の最小例

```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="../lib/mecha.js"></script>
<script>
MECHA.init(THREE, renderer, {style:'toon'});
const look = MECHA.pickLook(usedLooks, 'core#1');   // {palId, pattern}
const bot = MECHA.build({head:{a:'d',st:1}, body:{a:'r',st:2}, legs:{a:'b',st:1}, back:null, tail:{a:'d',st:1}, look});
scene.add(bot.root);
// 毎フレーム: MECHA.animate(bot, dt, {spd, air, t});  片づけ: MECHA.dispose(bot)
</script>
```

API のくわしい説明は `lib/mecha.js` の冒頭コメントにある。
