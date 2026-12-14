// Arma las copias en inglés y portugués de la página de testers (en/testers.html y pt/testers.html).
//
// Por qué: las landings en inglés y portugués invitan a ser tester con una cinta arriba; antes
// llevaban a testers.html, que está solo en castellano.
//
// Se edita solo testers.html (castellano). Si cambia un texto, hay que cambiar acá su fila: el
// generador falla si un texto de la tabla ya no está en la página. Después:
//     node tools/testers-langs.mjs           → escribe en/testers.html y pt/testers.html
//     node tools/testers-langs.mjs --check   → no escribe; falla si algo quedó viejo (lo corre npm test)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://berserkermod.github.io/';
const LANGS = { en: { idx: 0, html: 'en' }, pt: { idx: 1, html: 'pt-BR' } };

// [castellano, inglés, portugués]. Los nombres de la tarjeta y de "Activar código" son los de la app.
const TR = [
    ['Sé tester de BERSERKERMOD, la app de gimnasio para Android — Premium vitalicio gratis',
        'Become a BERSERKERMOD tester, the gym app for Android — free lifetime Premium',
        'Seja tester do BERSERKERMOD, o app de academia para Android — Premium vitalício grátis'],
    ['Probá BERSERKERMOD desde Google Play durante la prueba cerrada y llevate Premium vitalicio gratis. Dos pasos, sin formularios.',
        'Try BERSERKERMOD from Google Play during the closed test and get lifetime Premium for free. Two steps, no forms.',
        'Teste o BERSERKERMOD pelo Google Play durante o teste fechado e ganhe Premium vitalício grátis. Dois passos, sem formulários.'],
    ['content="Sé tester de BERSERKERMOD"', 'content="Become a BERSERKERMOD tester"', 'content="Seja tester do BERSERKERMOD"'],
    ['Probá la app desde Google Play y llevate Premium vitalicio gratis. Dos pasos, sin formularios.',
        'Try the app from Google Play and get lifetime Premium for free. Two steps, no forms.',
        'Teste o app pelo Google Play e ganhe Premium vitalício grátis. Dois passos, sem formulários.'],
    ['← Inicio', '← Home', '← Início'],
    ['Prueba cerrada · Google Play · Android', 'Closed test · Google Play · Android', 'Teste fechado · Google Play · Android'],
    ['Sé tester de <span class="accent">BERSERKERMOD</span>', 'Become a <span class="accent">BERSERKERMOD</span> tester', 'Seja tester do <span class="accent">BERSERKERMOD</span>'],
    ['Estamos por lanzar en Google Play y necesitamos gente real usando la app desde la tienda durante\n            <strong>14 días</strong>. A cambio, te llevás la app completa <strong>para siempre</strong>.',
        'We’re about to launch on Google Play and need real people using the app from the store for\n            <strong>14 days</strong>. In return, you get the full app <strong>forever</strong>.',
        'Estamos prestes a lançar no Google Play e precisamos de pessoas de verdade usando o app pela loja durante\n            <strong>14 dias</strong>. Em troca, você fica com o app completo <strong>para sempre</strong>.'],
    ['<strong>Premium vitalicio, gratis · primeros 25 testers</strong>', '<strong>Lifetime Premium, free · first 25 testers</strong>', '<strong>Premium vitalício, grátis · primeiros 25 testers</strong>'],
    ['Rutinas personalizadas, plan nutricional, estadísticas, IA — todo, sin vencimiento.',
        'Custom routines, nutrition plan, stats, AI — everything, no expiry.',
        'Rotinas personalizadas, plano alimentar, estatísticas, IA — tudo, sem vencimento.'],
    ['Se activa solo adentro de la app después de tu primer entrenamiento.',
        'It turns on by itself inside the app after your first workout.',
        'Ele é ativado sozinho dentro do app depois do seu primeiro treino.'],
    ['Cómo sumarte (2 minutos)', 'How to join (2 minutes)', 'Como participar (2 minutos)'],
    ['<h3>Unite al grupo de testers</h3>', '<h3>Join the testers group</h3>', '<h3>Entre no grupo de testers</h3>'],
    ['Google Play usa un grupo de Google para saber quién puede instalar la prueba. Entrá y tocá <strong>“Unirme al grupo”</strong>. No manda mails, no hay que hacer nada más ahí.',
        'Google Play uses a Google group to know who can install the test. Open it and tap <strong>“Join group”</strong>. It doesn’t send emails and there’s nothing else to do there.',
        'O Google Play usa um grupo do Google para saber quem pode instalar o teste. Entre e toque em <strong>“Participar do grupo”</strong>. Ele não manda e-mails e não precisa fazer mais nada lá.'],
    ['Unirme al grupo de testers →', 'Join the testers group →', 'Entrar no grupo de testers →'],
    ['Usá la <strong>misma cuenta de Google</strong> que tenés en tu teléfono Android.',
        'Use the <strong>same Google account</strong> you have on your Android phone.',
        'Use a <strong>mesma conta do Google</strong> que está no seu celular Android.'],
    ['Aceptá la prueba e instalá desde Google Play', 'Accept the test and install from Google Play', 'Aceite o teste e instale pelo Google Play'],
    ['Este link te lleva a la página de verificadores. Tocá <strong>“Convertirse en verificador”</strong> y después <strong>“Descargar en Google Play”</strong>.',
        'This link takes you to the testers page. Tap <strong>“Become a tester”</strong> and then <strong>“Download it on Google Play”</strong>.',
        'Este link leva à página de testadores. Toque no botão para <strong>se tornar testador</strong> e depois em <strong>baixar no Google Play</strong>.'],
    ['Aceptar la prueba en Google Play →', 'Accept the test on Google Play →', 'Aceitar o teste no Google Play →'],
    ['Si Play te dice que no sos verificador, esperá unos minutos después del paso 1 y volvé a abrir el link: la membresía del grupo tarda un toque en propagarse.',
        'If Play says you’re not a tester, wait a few minutes after step 1 and open the link again: joining the group takes a moment to go through.',
        'Se o Play disser que você não é testador, espere alguns minutos depois do passo 1 e abra o link de novo: a entrada no grupo demora um pouco para valer.'],
    ['Entrená y reclamá tu Premium', 'Train and claim your Premium', 'Treine e resgate seu Premium'],
    ['Abrí la app <strong>desde Google Play</strong>, registrá tu primer entrenamiento y en Inicio te va a aparecer la tarjeta <strong>“🎁 Sos tester de BERSERKERMOD”</strong>. Un toque y listo: Premium vitalicio en ese teléfono, más un código para reactivarlo si algún día cambiás de celular.',
        'Open the app <strong>from Google Play</strong>, log your first workout and the <strong>“🎁 You’re a BERSERKERMOD tester”</strong> card shows up on Home. One tap and you’re done: lifetime Premium on that phone, plus a code to turn it back on if you ever switch phones.',
        'Abra o app <strong>pelo Google Play</strong>, registre seu primeiro treino e no Início vai aparecer o cartão <strong>“🎁 Você é tester do BERSERKERMOD”</strong>. Um toque e pronto: Premium vitalício nesse celular, mais um código para reativar se um dia você trocar de celular.'],
    ['Lo único que pedimos', 'All we ask', 'Só pedimos isto'],
    ['Tener la app instalada desde Google Play <strong>al menos 14 días seguidos</strong>.',
        'Keep the app installed from Google Play <strong>for at least 14 days in a row</strong>.',
        'Manter o app instalado pelo Google Play <strong>por pelo menos 14 dias seguidos</strong>.'],
    ['No salir del grupo ni desinstalar hasta que avisemos que terminó la prueba.',
        'Don’t leave the group or uninstall until we say the test is over.',
        'Não sair do grupo nem desinstalar até avisarmos que o teste terminou.'],
    ['Usarla de verdad: cargá entrenamientos, probá funciones, rompela si podés.',
        'Really use it: log workouts, try features, break it if you can.',
        'Usar de verdade: registre treinos, teste as funções, quebre o app se conseguir.'],
    ['Si algo falla o te parece raro, contanos:', 'If something breaks or looks odd, tell us:', 'Se algo falhar ou parecer estranho, conte pra gente:'],
    ['No hace falta dejar reseña, ni pagar nada, ni dar datos personales.', 'No review, payment or personal data needed.', 'Não precisa deixar avaliação, pagar nada nem dar dados pessoais.'],
    ['Preguntas frecuentes', 'FAQ', 'Perguntas frequentes'],
    ['¿Sirve con iPhone?', 'Does it work on iPhone?', 'Funciona no iPhone?'],
    ['No, la prueba es solo de la versión Android en Google Play. En iPhone la app funciona igual desde',
        'No, the test is only for the Android version on Google Play. On iPhone the app works the same from',
        'Não, o teste é só da versão Android no Google Play. No iPhone o app funciona igual pelo'],
    [', pero no cuenta como tester.', ', but it doesn’t count as testing.', ', mas não conta como tester.'],
    ['¿Por qué el Premium aparece después del primer entrenamiento y no antes?',
        'Why does Premium show up after the first workout and not before?',
        'Por que o Premium aparece depois do primeiro treino e não antes?'],
    ['Porque la única forma de tener la app instalada desde Play durante la prueba cerrada es haber pasado por los pasos 1 y 2. El primer entrenamiento confirma que la app está funcionando en tu teléfono. No hay formulario, no hay código para copiar: se acredita solo.',
        'Because the only way to have the app installed from Play during the closed test is to have gone through steps 1 and 2. The first workout confirms the app is running on your phone. No form, no code to copy: it’s credited automatically.',
        'Porque a única forma de ter o app instalado pelo Play durante o teste fechado é ter passado pelos passos 1 e 2. O primeiro treino confirma que o app está funcionando no seu celular. Não tem formulário nem código para copiar: é creditado sozinho.'],
    ['¿Qué datos míos ven?', 'What data of mine do you see?', 'Quais dados meus vocês veem?'],
    ['Los mismos que cualquier usuario: ninguno. Tu historial vive en tu teléfono. Google Play nos muestra solamente un número total de testers, sin nombres ni emails. Más detalle en la',
        'The same as any user: none. Your history lives on your phone. Google Play only shows us a total number of testers, with no names or emails. More detail in the',
        'Os mesmos de qualquer usuário: nenhum. Seu histórico fica no seu celular. O Google Play só mostra para nós o número total de testers, sem nomes nem e-mails. Mais detalhes na'],
    ['<a href="privacy.html">política de privacidad</a>.', '<a href="privacy.html">privacy policy</a> (in Spanish).', '<a href="privacy.html">política de privacidade</a> (em espanhol).'],
    ['¿Qué pasa cuando termine la prueba?', 'What happens when the test ends?', 'O que acontece quando o teste acabar?'],
    ['Nada malo: tu Premium vitalicio queda activo para siempre, tus datos quedan donde están, y la app se actualiza sola a la versión pública desde Play.',
        'Nothing bad: your lifetime Premium stays active forever, your data stays where it is, and the app updates itself to the public version from Play.',
        'Nada de ruim: seu Premium vitalício continua ativo para sempre, seus dados ficam onde estão e o app se atualiza sozinho para a versão pública pelo Play.'],
    ['Cambié de teléfono, ¿pierdo el Premium?', 'I changed phones. Do I lose Premium?', 'Troquei de celular. Perco o Premium?'],
    ['No. Después de reclamarlo, la app te muestra un código de tester en Inicio. En el teléfono nuevo lo activás desde Perfil → Activar código. Guardalo en algún lado.',
        'No. After you claim it, the app shows you a tester code on Home. On the new phone you activate it in Profile → Activate code. Keep it somewhere safe.',
        'Não. Depois de resgatar, o app mostra um código de tester no Início. No celular novo você ativa em Perfil → Ativar código. Guarde em algum lugar.'],
    ['Ya hice todo y no me aparece la tarjeta', 'I did everything and the card doesn’t show up', 'Fiz tudo e o cartão não aparece'],
    ['Revisá que hayas abierto la app desde el ícono que instaló Google Play (no desde el navegador), y que tengas al menos un entrenamiento guardado. Si sigue sin aparecer, escribinos y lo resolvemos a mano.',
        'Check that you opened the app from the icon Google Play installed (not from the browser) and that you have at least one saved workout. If it still doesn’t show up, write to us and we’ll sort it out by hand.',
        'Confira se você abriu o app pelo ícone que o Google Play instalou (não pelo navegador) e se tem pelo menos um treino salvo. Se continuar sem aparecer, escreva pra gente e resolvemos manualmente.'],
    ['<a href="./">Inicio</a> · <a href="privacy.html">Privacidad</a> · <a href="terms.html">Términos</a> · <a href="./BERSERKERMOD.html">Abrir la app web</a>',
        '<a href="./">Home</a> · <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a> · <a href="./BERSERKERMOD.html">Open the web app</a>',
        '<a href="./">Início</a> · <a href="privacy.html">Privacidade</a> · <a href="terms.html">Termos</a> · <a href="./BERSERKERMOD.html">Abrir o app web</a>'],
];

function fail(msg) { console.error('✗ ' + msg); process.exit(1); }

// Links relativos → desde /en/ y /pt/: "./" queda (la landing del mismo idioma); el resto sube un nivel.
function relink(html) {
    return html.replace(/(\s(?:href|src)=")([^"]*)(")/g, (all, a, v, b) => {
        if (v === './' || v === '' || /^(#|\/|\?|\.\.\/|[a-z][a-z0-9+.-]*:)/i.test(v)) return all;
        return a + '../' + v.replace(/^\.\//, '') + b;
    });
}

export function build(src, lang) {
    const L = LANGS[lang];
    let h = src.replace(/\r\n/g, '\n');
    for (const row of TR) {
        if (!h.includes(row[0])) fail('testers.html ya no tiene este texto (actualizá su fila): ' + row[0].slice(0, 80));
        h = h.split(row[0]).join(row[1 + L.idx]);
    }
    h = h.replace('<html lang="es-AR">', `<html lang="${L.html}">`);
    h = h.replace(/(<link rel="canonical" href=")[^"]*(">)/, `$1${SITE}${lang}/testers.html$2`);
    h = h.replace(/(<meta property="og:url" content=")[^"]*(">)/, `$1${SITE}${lang}/testers.html$2`);
    h = relink(h);
    h = h.replace(/(<meta name="viewport"[^>]*>\n)/, '$1    <!-- Generado por tools/testers-langs.mjs a partir de testers.html: no editar a mano -->\n');
    return h;
}

const check = process.argv.includes('--check');
const src = readFileSync(path.join(ROOT, 'testers.html'), 'utf8');
for (const k of ['es', 'en', 'pt']) {
    const want = k === 'es' ? 'testers.html' : k + '/testers.html';
    if (!src.includes(`hreflang="${k === 'pt' ? 'pt-BR' : k}" href="${SITE}${want}"`)) fail('testers.html: falta el hreflang de ' + k);
}
let stale = 0;
for (const lang of Object.keys(LANGS)) {
    const out = build(src, lang);
    const file = path.join(ROOT, lang, 'testers.html');
    if (check) {
        const cur = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
        if (cur !== out) { stale++; console.error('✗ ' + lang + '/testers.html quedó viejo: corré node tools/testers-langs.mjs'); }
    } else writeFileSync(file, out);
}
if (check) { if (stale) process.exit(1); console.log('✓ testers en inglés y portugués al día'); }
else console.log('✓ escrito: en/testers.html, pt/testers.html');
