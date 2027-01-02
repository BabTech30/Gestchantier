// Après avoir ajouté ou changé des classes dans public/app.html, public/app.js ou public/app/ :
//   npm install && npm run build:css
const vars = (name, steps) => Object.fromEntries(steps.map(n => [n, `rgb(var(--${name}-${n}) / <alpha-value>)`]));

module.exports = {
  content: ['./public/app.html', './public/app.js', './public/app/*.js', './public/etabli.js', './public/batiments.js', './public/mentions-legales.html', './public/intervention.html', './public/intervention.js'],
  theme: {
    extend: {
      colors: {
        // ink et slate suivent le thème (variables CSS définies dans src/app.css)
        ink: vars('ink', [950, 900, 800, 700, 600]),
        slate: vars('slate', [100, 200, 300, 400, 500, 600, 700, 800]),
        onbrand: '#04060d',
        brand: { 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309' },
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(245,158,11,0.25), 0 12px 40px -12px rgba(245,158,11,0.55)',
      },
    },
  },
  plugins: [require('@tailwindcss/forms')],
};
