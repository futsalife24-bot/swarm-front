---
name: game-feel
description: ゲーム開発の専門語彙 約330語（16分類）。操作感・手応え・画面の見え方・性能の調整項目を名前で呼んで指定するときに使う。ブリーフの日常語を専門語に橋渡しする。
---

# ゲーム開発の専門語彙

## いつ使うか

- 操作感・手応え・画面の見え方・性能の調整を指示するとき、下の語彙から名前で呼んで指定する。「もっと気持ちよく」「重みがほしい」などの日常語だけで渡さない。
- ブリーフを書くとき、日常語の要望をこの語彙の専門語に置き換えてから渡す（「名前で呼べる調整項目」にする）。
- SWARM FRONT に直結するのは主に Game feel／Interface／Performance／Responsiveness。描画系（Light・Materials・Camera 等）は @Opi の技法28と重なる部分が多く、WebGL ゲームの範囲を超える項目（path tracing、ReSTIR、FFT ocean 等）も含む。該当しない項目は使わない。

## Game feel — 厚め（代表的な語の日常語の説明）

操作感・手応えの調整でいちばん使う分類。名前と意味をセットで覚える。

- **coyote time（コヨーテタイム）**: 足場の端から落ちた直後のほんの一瞬でもジャンプを受け付ける猶予。操作感の調整値として名前がある
- **hitstop（ヒットストップ）**: 攻撃が当たった瞬間、全体の動きを数フレーム止める。当たりの手応えを作る定番
- **impact frame（インパクトフレーム）**: 衝撃の瞬間に差し込む、誇張した1枚絵のフレーム
- **perceived latency（体感レイテンシ）**: 実際の処理時間ではなく、人が速い・遅いと感じる時間の方。協力プレイの「重さ」の話と地続き
- **screen shake・trauma（画面シェイク）**: 衝撃で画面を揺らす。揺れの強さ（trauma）を数値でためて、大きい衝撃ほど大きく揺らす
- **squash and stretch（スカッシュ＆ストレッチ）**: 物を潰したり伸ばしたりして、柔らかさ・重み・勢いを見せる。ハナミの素材表現もこの系統
- **easing curves（イージング）**: 動きの出だし・止まり方のなめらかさの型。直線的に動かすか、徐々に速く／遅くするか
- **anticipation, follow-through, overshoot（予備動作・余韻・行きすぎ）**: 動く前にためて、動いた後に余韻を残し、行きすぎて戻る。攻撃モーションの 50〜110ms の「ため」もこの系統
- **juice（ジュース）**: 気持ちよさの総称。音・見た目・振動を重ねて手応えを足すこと
- **feedback layering（フィードバックの重ね）**: 音＋見た目＋振動を同時に重ねること。1つだけでは薄い手応えを、重ねて濃くする
- **readability・telegraphing（読み取りやすさ・予告）**: 敵の攻撃を、動きや光で事前に読めるようにすること。いきなり当たるのは避ける
- **input buffering（入力バッファ）**: 少し早めの入力を受け付けておいて、動けるようになった瞬間に実行すること
- **jump buffering（ジャンプバッファ）**: 着地する直前のジャンプ入力を受け付けておいて、着地と同時に跳ぶこと
- **camera lead・look-ahead（カメラの先読み）**: 進む方向へカメラを少し先に寄せて、行き先が見えるようにすること

## 全リスト（16分類・約330語）

### Game feel

Coyote time / Jump buffering / Input buffering / Hitstop / Impact frame / Screen shake・trauma / Camera lead・look-ahead / Camera damping・smoothing / Acceleration curves / Deceleration・friction curves / Air control / Variable jump height / Apex hang・gravity modulation / Fast fall / Corner correction / Ledge forgiveness / Step-up・step offset / Slope handling / Animation cancelling / Animation principles (anticipation, follow-through, overshoot) / Squash and stretch / Easing curves / Root motion / Motion matching / Inverse kinematics (IK)・foot planting / Procedural animation / Ragdoll・active ragdoll / Juice / Feedback layering (sound + visual + haptic) / Haptics・rumble / Adaptive triggers / Aim assist・magnetism / Input dead zones・response curves / Turn rate・sensitivity curves / Readability・telegraphing / Weight・heft / Momentum preservation

### Fun and motivation

Core loop / Meta loop / Flow / Emergence / Systemic design / Affordance / Signifiers / Discoverability・secrets / Variable reward / Intrinsic vs extrinsic motivation / Mastery curve / Difficulty curve・pacing / Rubber-banding (difficulty) / Risk vs reward / Meaningful choice / Player agency / Player expression / Sandbox・toybox / Environmental storytelling / Ambient life / Points of interest density / Weenies・landmarks / Golden path / Breadcrumbing / Onboarding・FTUE / Teach by doing / Diegetic UI / Social presence / Collections・completionism / Daily rhythm・day-night routines / Photo mode / Replayability

### Responsiveness

Perceived latency / Optimistic UI / Graceful degradation / Progressive enhancement / Skeleton screens・placeholders / Instant feedback / Debounce・throttle / Prefetching / Loading masking (corridors, elevators, fades)

### Interface

Progressive disclosure / Information scent / Visual hierarchy / Gestalt principles / Fitts's law / Hick's law / Recognition over recall / Consistency・standards / Mental model / Wayfinding / Minimap・compass / Waypoints・markers / Contextual prompts / Focus states・controller navigation / Readable text at distance (legibility) / Safe area・overscan / Accessibility (remapping, subtitles, colour-blind modes, motion comfort) / Localization

### Responsiveness and multiplayer（＋systems correctness）

Client-side prediction / Server reconciliation / Rubber-banding (network) / Entity interpolation / Extrapolation・dead reckoning / Lag compensation・rewind / Rollback netcode / Authoritative server / Tick rate / Snapshot compression・delta encoding / Interest management・relevancy / Jitter buffer / Clock synchronization / Input-to-photon latency / Bandwidth budget / Cheat resistance / Systems correctness / Liveness / Deadlock freedom / Livelock / Starvation / Race conditions / Linearizability / Serializability / Eventual consistency / Idempotency / Atomicity / Determinism / Fixed timestep / Floating-point determinism / Large-world coordinates・origin rebasing / Invariants / Vacuously true / Fuzzing / Property-based testing / Golden・snapshot tests / Regression gates

### Performance

Frame budget / Frame pacing / Percentile frame times (p99 / 1% lows) / Hitches・stutter / CPU-bound vs GPU-bound / Bandwidth-bound・fill-rate-bound / Draw calls / State changes / Instancing・batching / GPU-driven rendering / Indirect draws / LOD / HLOD / Impostors / Culling (frustum, occlusion, distance, small-object) / Hierarchical Z-buffer (HZB) / Streaming / Asset compression (texture, mesh) / Shader precompilation・pipeline cache / Shader permutations / Register pressure・occupancy / Async compute / Time slicing・amortization / Job system・multithreading / Data-oriented design・cache locality / Memory pools・allocation-free frames / Dynamic resolution・upscaling / Variable rate shading (VRS) / Profiling・GPU timers / Overdraw / Thermal throttling

### Light

PBR / Linear colour space / HDR rendering / Global illumination (GI) / Multi-bounce GI / Path tracing / Ray tracing (hardware ray queries) / BVH・BLAS・TLAS / Radiance cache・irradiance cache / DDGI / Surfels / Voxel GI / Screen-space GI (SSGI) / ReSTIR (DI / GI) / Importance sampling / Next-event estimation / Russian roulette / Light probes・reflection probes / Image-based lighting (IBL) / Area lights / Photometric lights・IES profiles / Light clustering・tiled lighting / Emissive surfaces / Caustics / Physically based sun and sky intensity

### Shadows and darkness

Shadow maps / Cascaded shadow maps / Virtual shadow maps / Ray-traced shadows / PCF・PCSS soft shadows / Contact shadows / Shadow bias・acne・peter-panning / Ambient occlusion (SSAO / GTAO / RTAO) / Specular occlusion / Bent normals / Capsule shadows (characters)

### Materials and surfaces

BRDF / GGX・microfacet model / Multi-scatter・energy compensation / Clear coat / Sheen / Anisotropy / Subsurface scattering (SSS) / Translucency・transmission / Thin-film interference / Fresnel / Roughness・metalness workflow / Normal mapping / Parallax occlusion mapping (POM) / Displacement・tessellation / Detail maps / Triplanar mapping / Texture bombing・anti-tiling / Decals / Weathering・wear masks / Wetness・puddles / Snow・dust accumulation / Texel density / Virtual texturing / Scanned・photogrammetry materials / Material layering・blending

### Reflections

Screen-space reflections (SSR) / Ray-traced reflections / Planar reflections / Reflection probes・box projection / Glossy reflections / Hybrid reflections

### Sky, air and water

Physically based sky・atmospheric scattering / Aerial perspective / Volumetric fog・froxels / God rays・light shafts / Volumetric clouds / Participating media / Height fog / Rain・rain streaks・splashes / FFT ocean / Foam・whitecaps / Shoreline wetness / Underwater scattering・absorption / Refraction

### Camera（ポストプロセス含む）

Tone mapping (ACES / AgX) / Exposure・eye adaptation / Colour grading・LUT / White balance / Physical camera (aperture, shutter, ISO) / Depth of field・bokeh / Motion blur / Bloom・glare / Lens flare / Chromatic aberration / Vignetting / Film grain・sensor noise / Lens distortion / Halation / Image stability / TAA / TAAU・temporal upscaling / MSAA / FXAA / SMAA / Ghosting / Disocclusion / Motion vectors / Denoising (SVGF / a-trous) / Specular aliasing / Mip mapping / Anisotropic filtering / Temporal stability・flicker / Blue noise・dithering

### Geometry and detail

Virtualized geometry・meshlets / Mesh shaders / Alpha to coverage / Alpha testing vs alpha blending / Order-independent transparency / Hair and fur strands / Cloth simulation / Skinning・blend shapes / Silhouette detail / Bevelled edges・edge wear

### Nature

Foliage translucency / Wind animation (trunk, branch, leaf) / Grass blades / Procedural scattering / Biome・ecotope rules / Tree growth models (space colonization, L-systems) / Leaf litter / Terrain blending / Erosion・hydrology

### Audio

Spatial audio・HRTF / Occlusion・obstruction / Reverb zones・convolution reverb / Doppler effect / Ambience beds / Randomized variation (pitch, volume) / Audio LOD / Adaptive・dynamic music / Sound priority・voice limiting

### Production and quality

Kill switches・feature flags / A/B captures / Blind review / Reference matching (photo targets) / Look development / Telemetry・heatmaps / Playtesting / Crash reporting / Bisecting regressions / Visual regression testing

## 出典

- ゲーム開発の専門語彙 約330語: @ziwenxu_（2026-12-05、X ポスト 2129076297951322265）。@poteto の「想像できるものしか頼めない／新しい言葉を学べ」（2026-12-04）を引用した全面展開。下書き: `~/workspace/vault-drafts/2026-12-05-game-dev-vocabulary-ziwenxu.md`（Vault への保管は未済）
- ゲーム系4語の日常語の説明（coyote time／hitstop／impact frame／perceived latency）: @poteto の専門家用語12語からの抜粋（2026-12-04、SWARM開発デスクへ共有済み）。12語の全文は出典ポストを参照
