# koike0324-adventure-

別ゲーム向けの一人称移動・視点コントローラーです。

## コピーした機能
- PC：WASD移動、Shiftダッシュ、Spaceジャンプ、クリックでマウス視点ロック
- スマホ・タブレット：左側の仮想スティック移動、右側の画面スワイプ視点、JUMPボタン
- 一人称カメラ：上下左右の視点制御
- 重力・ジャンプ・地面追従
- 矩形コライダーとの衝突、壁沿いの移動
- 画面外に出た入力の解除

元ゲームの操作感に合わせた初期値（視点感度0.0055、移動速度0.15、ジャンプ速度0.36、重力0.019、プレイヤー半径0.5、目線高さ1.6）を採用しています。武器・敵・マップ・HP・オンライン通信は含みません。

## 導入例

Three.jsを使うゲームから読み込みます。Three.js本体はこのファイルに含めていないため、ゲーム側で用意した `THREE` を渡してください。

```js
import { FPSController } from './src/fps-controller.js';

const controller = new FPSController({
  THREE,
  camera,
  renderer,
  worldBounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
  colliders: [], // 例: { minX: -2, maxX: 2, minZ: -2, maxZ: 2, minY: 0, height: 3 }
  getGroundHeightAt: (x, z) => 0
});

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  controller.update(delta);
  renderer.render(scene, camera);
}
animate();

// ゲームを終了するとき
// controller.dispose();
```

## 注意
このリポジトリには元々ゲーム本体の `index.html` がなく、READMEだけの初期状態でした。そのため、操作システムを再利用できる独立モジュールとして追加しています。実際のゲームへの組み込みには、ゲーム本体側でThree.jsのシーン・カメラ・レンダラー・地形・障害物を用意し、上記のように接続してください。
