export default function Landscape() {
  return (
    <svg
      className="scape"
      aria-hidden
      viewBox="0 0 800 220"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#e4deef" />
          <stop offset=".65" stopColor="#ffe9d6" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence baseFrequency=".55" numOctaves="3" />
        </filter>
        <path
          id="tree"
          d="M0 0L-3 13 -1 12 -6 21 -3 20 -8 30 -4 28 -10 39 10 39 4 28 8 30 3 20 6 21 1 12 3 13Z"
        />
      </defs>
      <rect width="800" height="220" fill="url(#sky)" />
      <circle cx="572" cy="82" r="35" fill="#fff9e6" />
      {["#d9ccdc", "#c6bad4", "#b1a7c4", "#918bad", "#716e91"].map(
        (fill, i) => (
          <g key={fill} fill={fill}>
            <path
              d={
                "M0 220 " +
                Array.from({ length: 401 }, (_, j) => {
                  const x = j * 2;
                  return "L" + x + " " + height(x, i);
                }).join(" ") +
                "V220Z"
              }
            />
            {i > 1 &&
              Array.from({ length: 300 }, (_, j) => {
                const x = 800 - j * 2.1,
                  s =
                    (0.1 + Math.sin(j * 42) ** 4 * 0.65) * (i - 2) ** 2 * 0.45;
                return (
                  <use
                    key={j}
                    href="#tree"
                    transform={
                      "translate(" +
                      x +
                      " " +
                      (height(x, i) - 35 * s) +
                      ") scale(" +
                      s +
                      ")"
                    }
                  />
                );
              })}
          </g>
        ),
      )}
      <rect width="800" height="220" filter="url(#grain)" opacity=".15" />
      {[
        [425, 63],
        [453, 49],
        [468, 70],
        [650, 39],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={"translate(" + x + " " + y + ")"}
          d="M0 0q6 0 9 5q3-6 10-7"
          fill="none"
          stroke="#6b6178"
          strokeWidth="1.6"
        />
      ))}
    </svg>
  );
}
function height(x: number, i: number) {
  return (
    94 +
    i * 31 +
    24 * Math.sin(x / 87 + i * 1.5) +
    7 * Math.sin(x / 30 + i) +
    2 * Math.sin(x / 6) +
    Math.sin(x * 22) -
    Math.max(0, x - 570) * i * 0.083
  );
}
