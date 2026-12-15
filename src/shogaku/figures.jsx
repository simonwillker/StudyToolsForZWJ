/* 小学知識点まとめの図（すべて自作の簡単な SVG）。
   データの知識点に "figure": "<名前>" と書くと、まとめの下に出る。
   名前を足したら下の FIGURES に入れる（scripts/validateShogaku.mjs がここの名前を読んで確かめる）。 */

import React from "react";

const INK = "#2A2E27";
const SUB = "#6B7280";
const A = "#2F5D8A";
const B = "#C8743D";
const G = "#5B8C5A";

function Svg({ w = 320, h = 160, label, children }) {
  return (
    <svg className="sg-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      {children}
    </svg>
  );
}

function T({ x, y, children, size = 11, fill = INK, anchor = "middle", weight }) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} fontWeight={weight}>
      {children}
    </text>
  );
}

/** 10 のまとまり（7 と 3 で 10） */
function TensFrame() {
  return (
    <Svg h={90} label="10 のまとまりの図：7 個と 3 個で 10">
      {Array.from({ length: 10 }).map((_, i) => {
        const x = 40 + (i % 5) * 50;
        const y = 18 + Math.floor(i / 5) * 40;
        return (
          <g key={i}>
            <rect x={x - 20} y={y - 16} width={40} height={32} fill="#fff" stroke="#D1D5DB" />
            <circle cx={x} cy={y} r={11} fill={i < 7 ? A : B} />
          </g>
        );
      })}
      <T x={290} y={30} size={12} fill={A} anchor="end">● 7</T>
      <T x={290} y={72} size={12} fill={B} anchor="end">● 3</T>
    </Svg>
  );
}

/** 時計（長いはり・短いはり） */
function Clock() {
  const cx = 80;
  const cy = 80;
  return (
    <Svg h={160} label="時計の図：短いはりが 3、長いはりが 12 で 3 時">
      <circle cx={cx} cy={cy} r={68} fill="#fff" stroke={INK} strokeWidth="2" />
      {Array.from({ length: 12 }).map((_, i) => {
        const a = ((i + 1) * 30 - 90) * (Math.PI / 180);
        return (
          <T key={i} x={cx + Math.cos(a) * 54} y={cy + Math.sin(a) * 54 + 4} size={12}>
            {i + 1}
          </T>
        );
      })}
      <line x1={cx} y1={cy} x2={cx} y2={cy - 58} stroke={A} strokeWidth="3" />
      <line x1={cx} y1={cy} x2={cx + 36} y2={cy} stroke={B} strokeWidth="5" />
      <circle cx={cx} cy={cy} r={4} fill={INK} />
      <T x={170} y={50} anchor="start" fill={A}>長いはり：分（ふん）</T>
      <T x={170} y={70} anchor="start" fill={A}>1 目もり＝1 分、1 周＝60 分</T>
      <T x={170} y={100} anchor="start" fill={B}>短いはり：時（じ）</T>
      <T x={170} y={120} anchor="start" fill={B}>1 周＝12 時間</T>
      <T x={170} y={146} anchor="start" fill={SUB}>この時計は 3 時</T>
    </Svg>
  );
}

/** 数直線 */
function NumberLine() {
  return (
    <Svg h={70} label="数直線の図：0 から 100 まで、1 目もり 10">
      <line x1={20} y1={30} x2={300} y2={30} stroke={INK} strokeWidth="2" />
      {Array.from({ length: 11 }).map((_, i) => (
        <g key={i}>
          <line x1={20 + i * 28} y1={i % 5 === 0 ? 20 : 24} x2={20 + i * 28} y2={i % 5 === 0 ? 40 : 36} stroke={INK} />
          {i % 5 === 0 && <T x={20 + i * 28} y={56}>{i * 10}</T>}
        </g>
      ))}
      <circle cx={20 + 7 * 28} cy={30} r={5} fill={B} />
      <T x={20 + 7 * 28} y={14} fill={B}>70</T>
    </Svg>
  );
}

/** 円の中心・半径・直径 */
function CircleParts() {
  return (
    <Svg h={150} label="円の図：中心・半径・直径">
      <circle cx={80} cy={75} r={62} fill="#fff" stroke={INK} strokeWidth="2" />
      <circle cx={80} cy={75} r={3} fill={INK} />
      <line x1={80} y1={75} x2={142} y2={75} stroke={A} strokeWidth="2.5" />
      <line x1={36} y1={31} x2={124} y2={119} stroke={B} strokeWidth="2.5" />
      <T x={110} y={70} fill={A}>半径</T>
      <T x={62} y={56} fill={B}>直径</T>
      <T x={170} y={50} anchor="start">中心：まん中の点</T>
      <T x={170} y={74} anchor="start" fill={A}>半径：中心から円まで</T>
      <T x={170} y={98} anchor="start" fill={B}>直径：中心を通る端から端</T>
      <T x={170} y={124} anchor="start" weight="700">直径 ＝ 半径 × 2</T>
    </Svg>
  );
}

/** 分数のテープ図（3/4） */
function FractionBar() {
  return (
    <Svg h={90} label="分数の図：1 を 4 等分した 3 つ分が 4 分の 3">
      {Array.from({ length: 4 }).map((_, i) => (
        <rect key={i} x={20 + i * 70} y={20} width={70} height={30} fill={i < 3 ? "#BFDBFE" : "#fff"} stroke={INK} />
      ))}
      <T x={20} y={14} anchor="start" fill={SUB}>0</T>
      <T x={300} y={14} anchor="end" fill={SUB}>1</T>
      <T x={125} y={72} fill={A}>3 つ分 → 3/4（4 分の 3）</T>
      <T x={265} y={72} fill={SUB}>1 つ分 1/4</T>
    </Svg>
  );
}

/** 角の大きさ（直角・平角・1 回転） */
function Angles() {
  return (
    <Svg h={120} label="角の図：直角 90 度、2 直角 180 度、1 回転 360 度">
      <g>
        <line x1={20} y1={90} x2={90} y2={90} stroke={INK} strokeWidth="2" />
        <line x1={20} y1={90} x2={20} y2={20} stroke={INK} strokeWidth="2" />
        <rect x={20} y={78} width={12} height={12} fill="none" stroke={A} />
        <T x={55} y={110}>直角 90°</T>
      </g>
      <g>
        <line x1={115} y1={90} x2={205} y2={90} stroke={INK} strokeWidth="2" />
        <path d="M 180 90 A 20 20 0 0 0 140 90" fill="none" stroke={A} />
        <circle cx={160} cy={90} r={3} fill={INK} />
        <T x={160} y={110}>2 直角 180°</T>
      </g>
      <g>
        <circle cx={270} cy={60} r={28} fill="none" stroke={A} strokeDasharray="4 3" />
        <line x1={270} y1={60} x2={298} y2={60} stroke={INK} strokeWidth="2" />
        <circle cx={270} cy={60} r={3} fill={INK} />
        <T x={270} y={110}>1 回転 360°</T>
      </g>
    </Svg>
  );
}

/** 直方体と展開図 */
function CuboidNet() {
  const r = (x, y, w, h, f = "#fff") => <rect x={x} y={y} width={w} height={h} fill={f} stroke={INK} />;
  return (
    <Svg h={170} label="直方体の図と展開図の例">
      <g>
        <polygon points="20,60 90,60 90,130 20,130" fill="#fff" stroke={INK} />
        <polygon points="20,60 50,35 120,35 90,60" fill="#EFF6FF" stroke={INK} />
        <polygon points="90,60 120,35 120,105 90,130" fill="#DBEAFE" stroke={INK} />
        <T x={70} y={155} fill={SUB}>面 6・辺 12・頂点 8</T>
      </g>
      <g>
        {r(185, 10, 40, 30, "#EFF6FF")}
        {r(155, 40, 30, 50)}
        {r(185, 40, 40, 50, "#DBEAFE")}
        {r(225, 40, 30, 50)}
        {r(255, 40, 40, 50, "#DBEAFE")}
        {r(185, 90, 40, 30, "#EFF6FF")}
        <T x={225} y={155} fill={SUB}>展開図（一例）</T>
      </g>
    </Svg>
  );
}

/** 三角形・平行四辺形・台形の面積 */
function AreaFormulas() {
  return (
    <Svg h={150} label="面積の図：平行四辺形、三角形、台形">
      <polygon points="15,110 75,110 95,50 35,50" fill="#DBEAFE" stroke={INK} />
      <line x1={35} y1={50} x2={35} y2={110} stroke={B} strokeDasharray="3 3" />
      <T x={55} y={130}>底辺×高さ</T>
      <polygon points="120,110 200,110 150,50" fill="#FDE68A" stroke={INK} />
      <line x1={150} y1={50} x2={150} y2={110} stroke={B} strokeDasharray="3 3" />
      <T x={160} y={130}>底辺×高さ÷2</T>
      <polygon points="225,110 305,110 285,50 245,50" fill="#BBF7D0" stroke={INK} />
      <line x1={245} y1={50} x2={245} y2={110} stroke={B} strokeDasharray="3 3" />
      <T x={265} y={130}>(上底＋下底)×高さ÷2</T>
      <T x={160} y={22} fill={B}>点線＝高さ（底辺に垂直）</T>
    </Svg>
  );
}

/** 線対称・点対称 */
function Symmetry() {
  return (
    <Svg h={140} label="線対称と点対称の図">
      <polygon points="40,110 80,20 120,110 80,85" fill="#DBEAFE" stroke={INK} />
      <line x1={80} y1={10} x2={80} y2={125} stroke={B} strokeDasharray="4 3" />
      <T x={80} y={138}>線対称（対称の軸で折ると重なる）</T>
      <polygon points="200,40 260,40 280,100 220,100" fill="#FDE68A" stroke={INK} />
      <circle cx={240} cy={70} r={3.5} fill={B} />
      <T x={240} y={138}>点対称（中心で 180° 回すと重なる）</T>
    </Svg>
  );
}

/** 比例と反比例のグラフ */
function ProportionGraph() {
  const ax = (ox) => (
    <>
      <line x1={ox} y1={120} x2={ox + 120} y2={120} stroke={INK} />
      <line x1={ox} y1={120} x2={ox} y2={10} stroke={INK} />
      <T x={ox + 124} y={124} anchor="start" fill={SUB}>x</T>
      <T x={ox - 4} y={12} anchor="end" fill={SUB}>y</T>
      <T x={ox - 4} y={132} anchor="end" fill={SUB}>0</T>
    </>
  );
  const inv = [];
  for (let x = 1; x <= 10; x += 0.25) inv.push(`${180 + x * 11},${120 - (10 / x) * 10}`);
  return (
    <Svg h={150} label="比例のグラフは 0 を通る直線、反比例のグラフはなめらかな曲線">
      {ax(20)}
      <line x1={20} y1={120} x2={130} y2={20} stroke={A} strokeWidth="2.5" />
      <T x={75} y={146} fill={A}>比例 y＝決まった数×x</T>
      {ax(180)}
      <polyline points={inv.join(" ")} fill="none" stroke={B} strokeWidth="2.5" />
      <T x={240} y={146} fill={B}>反比例 x×y＝決まった数</T>
    </Svg>
  );
}

/** てこ（支点・力点・作用点とつり合い） */
function Lever() {
  return (
    <Svg h={140} label="てこの図：支点・力点・作用点。左右のおもりの重さ×支点からのきょりが等しいとつり合う">
      <line x1={20} y1={60} x2={300} y2={60} stroke={INK} strokeWidth="5" />
      <polygon points="160,62 145,92 175,92" fill={G} />
      <T x={160} y={108} fill={G}>支点</T>
      <rect x={52} y={64} width={16} height={22} fill={A} />
      <T x={60} y={102} fill={A}>作用点</T>
      <line x1={280} y1={20} x2={280} y2={56} stroke={B} strokeWidth="2.5" />
      <polygon points="280,58 274,46 286,46" fill={B} />
      <T x={280} y={14} fill={B}>力点</T>
      <T x={160} y={30} size={10} fill={SUB}>支点から力点が遠いほど、小さい力で持ち上がる</T>
      <T x={160} y={130} size={11} weight="700">左の（重さ×きょり）＝右の（重さ×きょり）でつり合う</T>
    </Svg>
  );
}

/** かん電池のつなぎ方（直列・並列） */
function Circuit() {
  const wire = (pts) => <polyline points={pts} fill="none" stroke={INK} strokeWidth="1.5" />;
  // 電池の記号（左の長い線が＋極、右の短く太い線が－極）
  const cell = (x, y) => (
    <g>
      <line x1={x} y1={y - 10} x2={x} y2={y + 10} stroke={INK} strokeWidth="2" />
      <line x1={x + 6} y1={y - 5} x2={x + 6} y2={y + 5} stroke={INK} strokeWidth="4" />
    </g>
  );
  const bulb = (x, y) => (
    <g>
      <circle cx={x} cy={y} r={9} fill="#FEF3C7" stroke={INK} />
      <line x1={x - 6} y1={y - 6} x2={x + 6} y2={y + 6} stroke={INK} />
      <line x1={x - 6} y1={y + 6} x2={x + 6} y2={y - 6} stroke={INK} />
    </g>
  );
  return (
    <Svg h={170} label="かん電池の直列つなぎと並列つなぎの回路図">
      {wire("20,100 20,30 140,30 140,100")}
      {wire("20,100 50,100")}
      {wire("56,100 80,100")}
      {wire("86,100 140,100")}
      {cell(50, 100)}
      {cell(80, 100)}
      {bulb(80, 30)}
      <T x={80} y={148} weight="700">直列つなぎ</T>
      <T x={80} y={164} size={10} fill={SUB}>電流が大きい・明るい</T>
      {wire("180,100 180,30 300,30 300,100")}
      {wire("180,100 215,100")}
      {wire("265,100 300,100")}
      {wire("215,100 215,124 237,124")}
      {wire("243,124 265,124 265,100")}
      {wire("215,100 237,100")}
      {wire("243,100 265,100")}
      {cell(237, 100)}
      {cell(237, 124)}
      {bulb(240, 30)}
      <T x={240} y={148} weight="700">並列つなぎ</T>
      <T x={240} y={164} size={10} fill={SUB}>1 個と同じ明るさ・長もち</T>
    </Svg>
  );
}

/** 月の形の見え方（太陽との位置関係） */
function MoonPhases() {
  const moon = (x, label, lit) => (
    <g key={label}>
      <circle cx={x} cy={50} r={18} fill="#374151" />
      {lit === "full" && <circle cx={x} cy={50} r={18} fill="#FDE68A" />}
      {lit === "right" && <path d={`M ${x} 32 A 18 18 0 0 1 ${x} 68 Z`} fill="#FDE68A" />}
      {lit === "left" && <path d={`M ${x} 32 A 18 18 0 0 0 ${x} 68 Z`} fill="#FDE68A" />}
      {lit === "crescent" && <path d={`M ${x} 32 A 18 18 0 0 1 ${x} 68 A 14 18 0 0 0 ${x} 32 Z`} fill="#FDE68A" />}
      <T x={x} y={84} size={10}>{label}</T>
    </g>
  );
  return (
    <Svg h={130} label="月の形の変化：新月、三日月、上弦の月、満月、下弦の月">
      {moon(35, "新月", "none")}
      {moon(97, "三日月", "crescent")}
      {moon(160, "上弦の月", "right")}
      {moon(223, "満月", "full")}
      {moon(285, "下弦の月", "left")}
      <T x={160} y={106} size={10} fill={SUB}>月は太陽の光を反射して光り、太陽のある側がかがやく</T>
      <T x={160} y={122} size={10} fill={SUB}>新月から約 29.5 日でもとの形にもどる</T>
    </Svg>
  );
}

export const FIGURES = {
  "tens-frame": TensFrame,
  clock: Clock,
  "number-line": NumberLine,
  "circle-parts": CircleParts,
  "fraction-bar": FractionBar,
  angles: Angles,
  "cuboid-net": CuboidNet,
  "area-formulas": AreaFormulas,
  symmetry: Symmetry,
  "proportion-graph": ProportionGraph,
  lever: Lever,
  circuit: Circuit,
  "moon-phases": MoonPhases,
};

export function Figure({ name }) {
  const F = FIGURES[name];
  return F ? <F /> : null;
}
