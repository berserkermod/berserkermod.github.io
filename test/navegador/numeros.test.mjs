// Que los números queden como se escribieron (auditoría dic 2026: A-13, A-14, A-6, A-7 y A-12).
import { browser, makeEnv, suite } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('números');

await Promise.all([
    group('Peso del primer ingreso: de 25 a 350 kg, también en libras', async (ok) => {
        const p = await b.phone({ env: makeEnv() }), t = await p.tab(); await t.go();
        await t.eval(`Object.assign(onbData,{name:'Prueba',age:'30',height:'178',sex:'M',country:'Argentina'});onbStep=2;renderOnboarding()`);
        const see = async () => ({ next: !(await t.eval(`document.getElementById('onb-next-btn').disabled`)), kg: Number(await t.eval('onbData.weight')), msg: ((await t.text('#onboarding')).match(/(Revisá el peso|Check your weight)[^.]*\./) || [''])[0] });
        // Escribe el peso como con los dedos, y sale del campo
        const weigh = async (v) => {
            await t.eval(`(()=>{const i=[...document.querySelectorAll('.onb-field')].find(f=>/Peso|Weight/.test(f.innerText)).querySelector('input');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
            return see();
        };
        let r = await weigh('72,5');
        ok('72,5 kg deja seguir, sin avisos', r.next && r.kg === 72.5 && !r.msg, r);
        r = await weigh('725');
        ok('725 kg no deja seguir y dice por qué', !r.next && r.msg === 'Revisá el peso: tiene que estar entre 25 y 350 kg.', r);
        await t.eval(`document.getElementById('onb-next-btn').click()`);
        ok('sigue en la misma pantalla', await t.eval('onbStep') === 2);
        await t.eval(`document.querySelectorAll('.onb-sex')[1].click()`); r = await see();
        ok('y al elegir otra cosa el aviso no se pierde', !r.next && !!r.msg && r.kg === 725, r);
        const edge = []; for (const v of ['24,9', '25', '350', '350,5']) edge.push((await weigh(v)).next);
        ok('los límites son 25 y 350', edge.join() === 'false,true,true,false', edge);
        await t.eval(`state.lang='en';await loadLang('en');onbData.weight='';onbData.imperial=true;renderOnboarding()`);
        r = await weigh('1598');
        ok('en libras también: 1598 lb (725 kg) no deja seguir', !r.next && r.msg === 'Check your weight: it should be between 56 and 771 lb.', r);
        r = await weigh('160');
        ok('160 lb sí', r.next && r.kg === 72.57 && !r.msg, r);
        const lb = []; for (const v of ['55', '56', '771', '772']) lb.push((await weigh(v)).next);
        ok('los límites en libras son los mismos', lb.join() === 'false,true,true,false', lb);
        await weigh('160'); await t.eval(`document.getElementById('onb-next-btn').click()`);
        ok('con un peso posible pasa a la pantalla siguiente', await t.eval('onbStep') === 3);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    })
]);

await b.close();
end();
