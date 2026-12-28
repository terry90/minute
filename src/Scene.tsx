export function Mark() {
  return (
    <svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true">
      <circle cx="20" cy="20" r="19" fill="#006451" />
      <path d="M20 5a15 15 0 0 1 14.5 18.9L20 20Z" fill="#c6f58a" />
      <path
        d="M20 10v10l-6 7"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
export function Scene({ intro = false }: { intro?: boolean }) {
  return (
    <svg className="scenery" viewBox="0 0 360 228" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2=".95" y2=".6">
          <stop stopColor="#0b443d" />
          <stop offset=".54" stopColor="#146452" />
          <stop offset="1" stopColor="#91b883" />
        </linearGradient>
        <linearGradient id="shadow">
          <stop stopColor="#073d36" stopOpacity=".84" />
          <stop offset="1" stopColor="#093c35" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="sunlight">
          <stop stopColor="#fbde94" stopOpacity=".44" />
          <stop offset="1" stopColor="#ffe8ac" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#e9e9a1" />
          <stop offset="1" stopColor="#398879" />
        </linearGradient>
        <path
          id="pine"
          d="M0 0l-2 12 1-1-3 10 2-1-4 12 3-2-5 14 5-2-6 12 8-2v7h2v-7l8 2-6-12 5 2-5-14 3 2-4-12 2 1-3-10 1 1z"
        />
        <g id="woods">
          {Array.from({ length: 36 }, (_, i) => (
            <use
              key={i}
              href="#pine"
              transform={
                'translate(' +
                i * 3 +
                ' ' +
                Math.cos(i * 0.5) * 2 +
                ') scale(' +
                (0.13 + 0.12 * Math.abs(Math.sin(i * 31.7))) +
                ')'
              }
            />
          ))}
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0h360v228H0z" />
      <circle cx="289" cy="76" r="130" fill="url(#sunlight)" />
      <circle cx="289" cy="76" r="30" fill="#ffe5a0" />
      <path fill="#f3f5bd" opacity=".23" d="M190 82q36-8 51-4l38 3-21 2h-68M296 63q34-9 61-2l3 2z" />
      <path fill="#92bb87" d="M0 93Q60 50 126 80T246 99l29-5q8-2 15 0l14 3q13-9 25-11l31-18v160H0Z" />
      <path fill="#599f7e" d="M0 91q94-20 174 7t96 18q18-1 35-12t55-10v134H0Z" />
      <path fill="#347e65" d="M0 92q80-15 162 12t99 19q30-8 50-8t49-6v119H0Z" />
      <use href="#woods" transform="translate(288 115) rotate(-8) scale(.8)" fill="#327c64" />
      <path fill="url(#lake)" d="M156 124h204v104H190Z" />
      <path
        stroke="#fff0b4"
        strokeWidth="1.5"
        opacity=".75"
        d="M260 128h37m-17 4h26m-32 6h20m-42-5h16m22 13h28"
      />
      <path fill="#206954" d="M0 115q52-29 131-9t143 26l-59 6q38 8 73 13l-142 33L0 178Z" />
      <use href="#woods" transform="translate(151 102) rotate(10)" fill="#206954" />
      <use href="#woods" transform="translate(300 138) rotate(-16)" fill="#145549" />
      <path fill="#145549" d="M0 168q137-7 234-14t126-27v101H0Z" />
      <g fill="#093f38">
        <use href="#pine" transform="translate(346 78) scale(1.7)" />
        <use href="#pine" transform="translate(320 105) scale(1.15)" />
        <use href="#pine" transform="translate(300 122) scale(.8)" />
        <use href="#woods" transform="translate(230 155) rotate(-5)" />
        <path d="M0 135q46-1 109 20t138 16q56-4 113-23v80H0Z" />
      </g>
      <path
        fill="none"
        stroke="#103f33"
        strokeWidth="1.6"
        strokeLinecap="round"
        d="M215 66q5-1 8 4 2-6 7-7m1-12q4 0 6 3 1-4 5-5m6 11q3 0 5 2 1-4 5-4"
      />
      {!intro && <path fill="url(#shadow)" d="M0 0h288v228H0z" />}
    </svg>
  )
}
