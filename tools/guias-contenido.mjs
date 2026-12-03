// Contenido de las guías (guias/*.html). Las arma tools/guias.mjs con el mismo encabezado,
// pie y datos para buscadores. Las rutinas y las reglas de carga salen de la app
// (getRoutinePlan y nextLoad); la evidencia, de la auditoría científica del 3-nov-2026
// (posición del ACSM de 2026 y metaanálisis de Pelland y colegas de 2026).
// Al cambiar una guía: subir `updated` y correr `node tools/guias.mjs`.

const tabla = (cabeza, filas) => `<div class="g-table"><table>
<thead><tr>${cabeza.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
<tbody>
${filas.map((f) => `<tr>${f.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}
</tbody>
</table></div>`;

export const GUIAS = [
    {
        slug: 'rutina-gimnasio-principiantes',
        title: 'Rutina de gimnasio para principiantes: plan de 3 días',
        desc: 'Una rutina de cuerpo completo de 3 días para arrancar en el gimnasio: ejercicios, series, repeticiones, descansos y cómo subir el peso semana a semana.',
        h1: 'Rutina de gimnasio para principiantes: plan de 3 días',
        lead: 'Si recién arrancás, no necesitás una rutina complicada. Necesitás una que trabaje todo el cuerpo, que puedas sostener y que te diga cuándo subir el peso. Esta es la que arma BERSERKERMOD para alguien que empieza y entrena 3 días por semana.',
        published: '2026-12-03', updated: '2026-12-03',
        related: ['cuando-subir-el-peso', 'cuantas-series-por-musculo', 'full-body-torso-pierna-ppl'],
        body: `
<h2>Por qué 3 días de cuerpo completo</h2>
<p>Con 3 días por semana trabajás todo el cuerpo en cada sesión, con ejercicios distintos cada día. Así practicás la técnica seguido y juntás suficiente trabajo semanal para progresar, sin sesiones eternas. Dejá al menos un día de descanso entre sesiones: por ejemplo, lunes, miércoles y viernes.</p>

<h2>La rutina</h2>
<p>Cada día tiene un ejercicio grande de piernas, uno de empuje y uno de tirón, y después algo de brazos y abdomen. Los días se alternan: A, B, C y vuelta a empezar.</p>

<h3>Día A</h3>
${tabla(['Ejercicio', 'Series × reps', 'Descanso'], [
    ['Sentadilla', '3 × 8-10', '90 s'],
    ['Press de banca plano', '3 × 8-10', '90 s'],
    ['Remo con barra', '3 × 8-10', '90 s'],
    ['Curl de bíceps', '2 × 10-12', '60 s'],
    ['Extensión de tríceps en polea', '2 × 10-12', '60 s'],
    ['Crunch', '2 × 12-15', '45 s'],
    ['Plancha lateral', '2 × 20-30 s por lado', '45 s'],
])}

<h3>Día B</h3>
${tabla(['Ejercicio', 'Series × reps', 'Descanso'], [
    ['Peso muerto rumano', '3 × 8-10', '90 s'],
    ['Press inclinado', '3 × 8-10', '90 s'],
    ['Jalón en polea', '3 × 8-10', '90 s'],
    ['Press militar', '2 × 10-12', '60 s'],
    ['Curl martillo', '2 × 10-12', '60 s'],
    ['Elevación de piernas acostado', '2 × 10-15', '45 s'],
    ['Plancha', '2 × 20-40 s', '45 s'],
])}

<h3>Día C</h3>
${tabla(['Ejercicio', 'Series × reps', 'Descanso'], [
    ['Hip thrust', '3 × 8-10', '90 s'],
    ['Press de banca con mancuernas', '3 × 8-10', '90 s'],
    ['Remo con mancuerna', '3 × 8-10', '90 s'],
    ['Prensa de piernas', '3 × 10-12', '60 s'],
    ['Curl femoral', '2 × 10-12', '60 s'],
    ['Press francés', '2 × 10-12', '60 s'],
    ['Plancha lateral', '2 × 20-30 s por lado', '45 s'],
    ['Dead bug', '2 × 10 por lado', '45 s'],
])}

<h2>Cuánto peso poner la primera vez</h2>
<p>Elegí un peso con el que termines la serie sintiendo que podrías hacer 2 o 3 repeticiones más con buena técnica. Eso se llama dejar repeticiones en reserva.</p>
<ul>
<li><b>Ejercicios grandes</b> (sentadilla, press, remo, peso muerto rumano, hip thrust): dejá 2 o 3 en reserva.</li>
<li><b>Ejercicios chicos</b> (curl, tríceps, prensa, femoral): podés llegar más cerca del límite, a 0 a 2 en reserva.</li>
</ul>
<p>No hace falta llegar al fallo. La posición del ACSM (Colegio Americano de Medicina del Deporte) de 2026 dice que no es necesario para ganar fuerza ni músculo.</p>

<h2>Por qué jalón en polea y no dominadas</h2>
<p>Las dominadas y los fondos con tu propio peso son difíciles al principio y no se pueden ajustar: o salen o no salen. El jalón en polea y el press con mancuernas trabajan los mismos músculos y te dejan subir de a poco. En los planes de nivel intermedio las dominadas ya aparecen.</p>

<h2>Cómo progresar semana a semana</h2>
<p>Cada ejercicio tiene un rango de repeticiones, por ejemplo 8 a 10. Cuando hacés el tope del rango en todas las series, la próxima vez subís el peso más chico que exista en tu gimnasio. Si no llegás, repetís el peso e intentás sumar repeticiones. Está explicado paso a paso en la guía <a href="cuando-subir-el-peso.html">cuándo subir el peso</a>.</p>

<h2>Errores comunes al empezar</h2>
<ul>
<li><b>Cambiar de rutina cada dos semanas.</b> No da tiempo a progresar. Sostené el plan al menos 8 a 12 semanas.</li>
<li><b>Copiar la rutina de alguien avanzado.</b> Más series no es mejor si no te recuperás entre sesiones.</li>
<li><b>No anotar.</b> Si no sabés qué levantaste la semana pasada, no sabés si progresás.</li>
<li><b>Saltearse piernas o espalda.</b> El plan está armado para que todo el cuerpo reciba trabajo parecido.</li>
</ul>

<h2>Antes de arrancar</h2>
<p>Si tenés una lesión, alguna enfermedad o hace mucho que no hacés actividad física, consultá con un médico antes de empezar. Y pedile al profe del gimnasio que te mire la técnica en los primeros ejercicios.</p>
`,
        cta: { title: 'Esta rutina, armada para vos', text: 'BERSERKERMOD te arma la rutina según tu nivel, tus días y tu objetivo, te cronometra los descansos y te dice cuándo subir el peso. Es gratis y no te pide cuenta.', btn: 'Armar mi rutina gratis →' },
    },
    {
        slug: 'cuando-subir-el-peso',
        title: 'Cuándo subir el peso en el gimnasio: la doble progresión',
        desc: 'Cuándo y cuánto subir el peso en cada ejercicio: la doble progresión con un ejemplo, los saltos reales de barra, mancuernas y máquinas, y qué hacer si te quedás corto.',
        h1: 'Cuándo subir el peso en el gimnasio',
        lead: 'La regla más simple, y la que mejor le funciona a la mayoría, se llama doble progresión: primero subís las repeticiones y, cuando completás el rango, subís el peso. Así funciona y así la aplica BERSERKERMOD.',
        published: '2026-12-03', updated: '2026-12-03',
        related: ['rutina-gimnasio-principiantes', 'cuantas-series-por-musculo', 'rutina-gluteos-piernas-mujeres'],
        body: `
<h2>La regla, en tres pasos</h2>
<ol>
<li>Cada ejercicio tiene un rango de repeticiones, por ejemplo 8 a 10.</li>
<li>Mientras no llegues a 10 en todas las series, repetís el peso e intentás sumar repeticiones.</li>
<li>Cuando hacés 10 en todas las series de trabajo, la próxima vez subís el peso. Con el peso nuevo vas a volver a hacer 8 o 9, y empieza otra vuelta.</li>
</ol>

<h2>Un ejemplo con números</h2>
<p>Press de banca, 3 series de 8 a 10 repeticiones:</p>
${tabla(['Sesión', 'Peso', 'Repeticiones', 'La próxima vez'], [
    ['1', '40 kg', '10, 9, 8', 'Repetís 40 kg'],
    ['2', '40 kg', '10, 10, 9', 'Repetís 40 kg'],
    ['3', '40 kg', '10, 10, 10', 'Subís a 42,5 kg'],
    ['4', '42,5 kg', '9, 8, 8', 'Repetís 42,5 kg'],
])}

<h2>Cuánto subir: el salto que existe en tu gimnasio</h2>
<ul>
<li><b>Barra:</b> 2,5 kg en total, un disco de 1,25 kg de cada lado.</li>
<li><b>Mancuernas:</b> de a 1 kg en las livianas, hasta 10 kg. Después, la siguiente que haya en tu gimnasio, que suele ir de a 2 o de a 2,5 kg.</li>
<li><b>Máquinas:</b> una placa, que suele ser de 5 kg.</li>
<li><b>En libras:</b> 5 lb en la barra.</li>
</ul>

<h2>Con pesos livianos, primero más repeticiones</h2>
<p>Con poco peso, el salto mínimo es enorme: pasar de una mancuerna de 5 kg a una de 6 kg es un 20 % más. En esos casos conviene estirar el rango y hacer 2 repeticiones más que el tope (12 en vez de 10) antes de subir. La app aplica esta regla cuando el salto supera el 10 % del peso que venís usando.</p>

<h2>Si te quedás corto</h2>
<ul>
<li>Si en <b>todas</b> las series quedaste debajo del rango (por ejemplo 7, 6 y 6 en un rango de 8 a 10), bajá un escalón y volvé a construir desde ahí.</li>
<li>Si una sola serie salió floja, no pasa nada: repetí el peso.</li>
<li>Si volvés después de más de 4 semanas sin hacer el ejercicio, arrancá con alrededor del 90 % del último peso.</li>
</ul>

<h2>Cuánto esfuerzo en cada serie</h2>
<p>No hace falta llegar al fallo. Para ganar músculo y fuerza alcanza con terminar cerca: dejar 1 a 3 repeticiones en reserva en los ejercicios grandes (2 o 3 si recién empezás) y 0 a 2 en los chicos. Así lo recomienda la posición del ACSM de 2026, y te deja llegar mejor a la próxima sesión.</p>

<h2>Si un ejercicio se estanca</h2>
<p>Si pasan varias semanas sin que suban ni las repeticiones ni el peso, revisá lo básico antes de cambiar la rutina: cuánto dormís, si comés suficiente proteína y calorías, y si estás haciendo más series de las que te podés recuperar. La guía <a href="cuantas-series-por-musculo.html">cuántas series por semana</a> te ayuda con lo último.</p>
`,
        cta: { title: 'La cuenta la hace la app', text: 'BERSERKERMOD mira lo que anotaste la última vez y te propone el peso de hoy, con saltos que existen en tu gimnasio. Si te quedás corto o volvés de un parate, te sugiere bajar.', btn: 'Probar gratis →' },
    },
    {
        slug: 'cuantas-series-por-musculo',
        title: 'Cuántas series por semana necesitás para ganar músculo',
        desc: 'Cuántas series por músculo por semana hacen falta para ganar masa muscular, cómo contarlas y cómo repartirlas, según el ACSM (2026) y los metaanálisis recientes.',
        h1: 'Cuántas series por semana para ganar músculo',
        lead: 'El volumen semanal, o sea cuántas series exigentes hacés por músculo en la semana, es de lo que más influye en cuánto músculo ganás. Esto es lo que dice la evidencia más reciente y cómo llevarlo a tu rutina.',
        published: '2026-12-03', updated: '2026-12-03',
        related: ['full-body-torso-pierna-ppl', 'cuando-subir-el-peso', 'rutina-gimnasio-principiantes'],
        body: `
<h2>La respuesta corta</h2>
<ul>
<li>Con unas pocas series por semana ya hay progreso, sobre todo si recién empezás.</li>
<li>La posición del ACSM (Colegio Americano de Medicina del Deporte) de 2026 recomienda <b>al menos 10 series por músculo por semana</b> para ganar masa muscular.</li>
<li>Más series siguen sumando, pero cada vez menos. Un metaanálisis de Pelland y colegas de 2026 no encontró un techo claro para el músculo, aunque cada serie extra aporta menos que la anterior.</li>
<li>Para la fuerza es distinto: la mayor parte de la mejora llega con pocas series por semana de cada ejercicio, y sumar muchas más aporta poco.</li>
</ul>

<h2>Cómo contar las series</h2>
<ul>
<li>Contá 1 serie para el músculo principal del ejercicio: el press de banca suma 1 a pecho.</li>
<li>Para los músculos que ayudan, contá media: ese mismo press suma media serie a tríceps y media a hombros.</li>
<li>Solo cuentan las series de trabajo, no las de calentamiento.</li>
</ul>
<p>Ejemplo: si en la semana hacés 3 series de press de banca, 3 de press inclinado y 3 de aperturas, tu pecho suma 9 series. Tus tríceps suman 3 de los dos press (6 series × 0,5), más las que hagas directo para tríceps.</p>

<h2>Un rango práctico según tu nivel</h2>
${tabla(['Nivel', 'Series por músculo por semana'], [
    ['Recién empezás', '6 a 10: alcanza para progresar bien'],
    ['Intermedio', '10 a 20'],
    ['Avanzado', 'Arrancá cerca de 20 y sumá 2 cada 4 a 6 semanas, solo si seguís progresando'],
])}
<p>No hace falta que todos los músculos estén en el mismo número. Podés priorizar los que más te importan y dejar el resto más cerca del mínimo.</p>

<h2>Cómo repartirlas en la semana</h2>
<ul>
<li>No metas todo en un día. Pasadas unas 10 a 12 series de un mismo músculo en una sesión, las últimas rinden menos y cansan más.</li>
<li>Repartir el volumen en 2 días o más te deja hacer cada serie con mejor calidad. La frecuencia, por sí sola, cambia poco el resultado si el volumen semanal es el mismo (ACSM 2026).</li>
</ul>
<p>Cómo queda eso según cuántos días entrenás está en la guía <a href="full-body-torso-pierna-ppl.html">full body, torso-pierna o PPL</a>.</p>

<h2>Señales de que te pasaste</h2>
<ul>
<li>Las cargas bajan semana a semana.</li>
<li>El dolor muscular no se va entre una sesión y la siguiente del mismo músculo.</li>
<li>Dormís mal o llegás sin ganas a cada sesión.</li>
</ul>
<p>Si te pasa, hacé una semana más liviana, con menos series, y volvé con un poco menos de volumen que antes.</p>
`,
        cta: { title: 'Tus series, contadas solas', text: 'El mapa del cuerpo de BERSERKERMOD cuenta las series de la semana por músculo, de frente y de espalda, y te muestra si estás en el rango para crecer. Gratis.', btn: 'Ver mi mapa del cuerpo →' },
    },
    {
        slug: 'full-body-torso-pierna-ppl',
        title: 'Full body, torso-pierna o PPL: qué rutina elegir',
        desc: 'Qué división de rutina conviene según cuántos días entrenás: full body, torso-pierna (upper/lower) o push-pull-legs, con un ejemplo de cada una.',
        h1: 'Full body, torso-pierna o PPL: cuál elegir',
        lead: 'La mejor división es la que encaja en tu semana y podés sostener. Lo que más pesa en el resultado es cuántas series hacés por músculo y que progreses en los ejercicios. El nombre de la rutina viene después.',
        published: '2026-12-03', updated: '2026-12-03',
        related: ['cuantas-series-por-musculo', 'rutina-gimnasio-principiantes', 'cuando-subir-el-peso'],
        body: `
<h2>Según cuántos días entrenás</h2>
${tabla(['Días por semana', 'División', 'Cómo queda'], [
    ['2 o 3', 'Full body', 'Todo el cuerpo en cada sesión, con ejercicios distintos cada día'],
    ['4', 'Torso-pierna', 'Torso, pierna, torso, pierna: cada músculo 2 veces por semana'],
    ['5', 'PPL + torso-pierna', 'Empuje, tirón, pierna, torso y pierna'],
    ['6', 'PPL dos veces', 'Empuje, tirón, pierna, y otra vuelta'],
])}

<h2>Full body (2 o 3 días)</h2>
<p>Es la mejor opción si recién arrancás o tenés poco tiempo. Cada sesión tiene un ejercicio grande de piernas, uno de empuje y uno de tirón, más algo de brazos y abdomen. La contra: si querés mucho volumen, las sesiones se alargan. Tenés un plan completo en la guía <a href="rutina-gimnasio-principiantes.html">rutina para principiantes</a>.</p>

<h2>Torso-pierna (4 días)</h2>
<p>Dos días de torso y dos de piernas, así cada músculo se trabaja 2 veces por semana. En BERSERKERMOD, un día de piernas se enfoca en los cuádriceps y el otro en la parte de atrás:</p>
${tabla(['Día', 'Ejercicios principales'], [
    ['Torso A', 'Press de banca, remo con barra, press militar, jalón, laterales, tríceps y bíceps'],
    ['Piernas A (cuádriceps)', 'Sentadilla, prensa, extensión de cuádriceps, curl femoral y pantorrillas'],
    ['Torso B', 'Dominadas, press inclinado con mancuernas, remo con mancuerna, pec deck, face pull y brazos'],
    ['Piernas B (posterior)', 'Peso muerto rumano, hip thrust, sentadilla búlgara, abductor y pantorrillas'],
])}

<h2>Push-pull-legs (5 o 6 días)</h2>
<p>Empuje (pecho, hombros y tríceps), tirón (espalda y bíceps) y piernas. Con 6 días hacés la vuelta dos veces; con 5, la app completa la semana con un día de torso y uno de piernas. La contra: si faltás un día, se desarma la semana, así que pide constancia.</p>

<h2>¿Cuál da más músculo?</h2>
<p>Con el mismo volumen semanal, la frecuencia cambia poco el resultado: así lo dice la posición del ACSM de 2026. Elegí por tu agenda. Si dudás entre dos opciones, elegí la de menos días: un plan de 3 días que cumplís siempre rinde más que uno de 6 que cumplís a medias.</p>

<h2>Si tu objetivo es la fuerza</h2>
<p>Conviene hacer los básicos, como la sentadilla y el press de banca, al menos 2 veces por semana. El ACSM recomienda 2 sesiones semanales o más con cargas altas para la fuerza. Con objetivo fuerza, la app repite esos dos ejercicios en la semana: un día pesado y otro más liviano.</p>
`,
        cta: { title: 'Decile tus días y listo', text: 'BERSERKERMOD elige la división según los días que entrenás, tu nivel y tu objetivo. Si después cambiás de días, se rearma sin perder tu historial.', btn: 'Armar mi rutina gratis →' },
    },
    {
        slug: 'rutina-gluteos-piernas-mujeres',
        title: 'Rutina de glúteos y piernas para mujeres en el gimnasio',
        desc: 'Cómo priorizar glúteos y piernas en el gimnasio sin alargar las sesiones: los ejercicios que más rinden, una rutina de 3 días y qué pasa con el ciclo menstrual.',
        h1: 'Rutina de glúteos y piernas para mujeres',
        lead: 'Las mujeres ganan músculo y fuerza en la misma proporción que los hombres, así que los principios son los mismos. Lo que cambia es qué querés priorizar. Si tu prioridad son glúteos y piernas, así se hace sin pasar dos horas en el gimnasio.',
        published: '2026-12-03', updated: '2026-12-03',
        related: ['cuando-subir-el-peso', 'cuantas-series-por-musculo', 'rutina-gimnasio-principiantes'],
        body: `
<h2>Priorizar no es sumar</h2>
<p>Si le agregás series a glúteos y piernas sin sacar de otro lado, las sesiones se alargan y te cuesta más recuperarte. Lo práctico es pasar series: más para glúteos, isquiotibiales y cuádriceps, y algunas menos para pecho, hombros y brazos. Así lo hace BERSERKERMOD cuando elegís la prioridad "glúteos y piernas".</p>

<h2>Los ejercicios que más rinden</h2>
<ul>
<li><b>Hip thrust:</b> el más directo para glúteos, y se puede cargar mucho.</li>
<li><b>Peso muerto rumano:</b> glúteos e isquiotibiales.</li>
<li><b>Sentadilla o prensa:</b> cuádriceps y glúteos.</li>
<li><b>Sentadilla búlgara:</b> una pierna por vez, cuádriceps y glúteos.</li>
<li><b>Abductor en máquina:</b> el glúteo medio, la parte de arriba y del costado.</li>
<li><b>Curl femoral:</b> isquiotibiales.</li>
</ul>

<h2>Una rutina de 3 días con prioridad en piernas</h2>
<p>Es la rutina para principiantes con la prioridad puesta en glúteos y piernas. Cada día suma además un par de ejercicios de abdomen.</p>
${tabla(['Día', 'Piernas y glúteos', 'Torso'], [
    ['A', 'Sentadilla 4 × 8-10', 'Press de banca 3 × 8-10 · Remo con barra 3 × 8-10'],
    ['B', 'Peso muerto rumano 3 × 8-10', 'Press inclinado 3 × 8-10 · Jalón 3 × 8-10 · Press militar 2 × 10-12 · Curl martillo 2 × 10-12'],
    ['C', 'Hip thrust 5 × 8-10 · Prensa 5 × 10-12 · Curl femoral 4 × 10-12', 'Press con mancuernas 3 × 8-10 · Remo con mancuerna 3 × 8-10 · Press francés 2 × 10-12'],
])}
<p>Si entrenás 4 días, conviene hacer dos de piernas y dos de torso: un día de piernas para cuádriceps (sentadilla, prensa, extensión) y otro para la parte de atrás (peso muerto rumano, hip thrust, búlgara y abductor).</p>

<h2>Con mancuernas livianas, primero repeticiones</h2>
<p>Con mancuernas de 3 kg, pasar a las de 4 kg es más de un 30 % de golpe. Conviene sumar repeticiones, hasta 2 más que el tope del rango, antes de subir el peso. Está explicado en la guía <a href="cuando-subir-el-peso.html">cuándo subir el peso</a>.</p>

<h2>¿Y el ciclo menstrual?</h2>
<p>No hace falta cambiar la rutina según la fase del ciclo: el mejor estudio hasta hoy, de 2026, no encontró ventaja en hacerlo. Lo que sí vale la pena mirar es otra cosa: si el período deja de venir, puede ser una señal de que estás comiendo poco para todo lo que entrenás. En ese caso, consultalo con un médico.</p>
`,
        cta: { title: 'Elegí tu prioridad en la app', text: 'En BERSERKERMOD elegís priorizar glúteos y piernas y la rutina se arma sola, sin sesiones más largas. Tiene registro del período opcional y todo esto es gratis.', btn: 'Armar mi rutina gratis →' },
    },
    {
        slug: 'app-para-entrenadores-personales',
        title: 'Cómo pasarle la rutina a tus alumnos sin Excel ni WhatsApp',
        desc: 'Una forma ordenada de mandar rutinas a tus alumnos, ver qué cargaron serie por serie, responder controles semanales y llevar los cobros, sin que instalen nada.',
        h1: 'Cómo pasarle la rutina a tus alumnos (sin Excel ni WhatsApp)',
        lead: 'Si sos entrenador personal, seguramente mandás las rutinas en PDF, en Excel o por WhatsApp. El problema no es mandarlas: es no saber después si tu alumno entrenó, qué cargó y cómo llegó a fin de semana.',
        published: '2026-12-03', updated: '2026-12-03',
        related: ['cuando-subir-el-peso', 'cuantas-series-por-musculo', 'full-body-torso-pierna-ppl'],
        body: `
<h2>Lo que se pierde con el PDF y el WhatsApp</h2>
<ul>
<li>No ves si entrenó hasta que te lo cuenta.</li>
<li>No sabés qué peso usó, así que ajustar la carga es adivinar.</li>
<li>Las dudas y los videos de técnica se mezclan con el resto de los chats.</li>
<li>Los cobros quedan en otra planilla.</li>
</ul>

<h2>Qué pedirle a una app para entrenadores</h2>
<ol>
<li>Que tu alumno no tenga que instalar nada ni crear una cuenta.</li>
<li>Que registre kilos y repeticiones de cada serie, no solo "hice la rutina".</li>
<li>Un control semanal corto, con energía, descanso y peso, que puedas responder.</li>
<li>Alertas de quién no entrena o se estancó, para no revisar alumno por alumno.</li>
<li>Evaluaciones periódicas con los datos ya calculados.</li>
<li>Un precio que no se dispare cuando sumás alumnos.</li>
</ol>

<h2>Cómo lo resuelve el modo Coach de BERSERKERMOD</h2>
<ol>
<li><b>Armás la rutina.</b> Cargás al alumno con su ficha y la app te arma la base según su objetivo y su nivel. Vos la ajustás.</li>
<li><b>Se la mandás.</b> Va con un link o un QR, con tu logo y tu color. Tu alumno la abre en el navegador, sin instalar nada.</li>
<li><b>Ves cómo entrena.</b> En cada sesión anota kilos y repeticiones, y vos lo ves en tu panel con flechas de progreso.</li>
<li><b>Le respondés.</b> Cada semana contesta 6 preguntas y vos le respondés. Si tiene dudas de técnica, te manda un video y se lo corregís.</li>
<li><b>Mostrás resultados.</b> Cada 4 semanas armás una evaluación con el cumplimiento, las cargas, el peso y la energía ya calculados. Al final, un balance del programa con una imagen para compartir.</li>
<li><b>Ordenás los cobros.</b> Anotás quién pagó y le mandás un recordatorio por WhatsApp a quien se atrasó.</li>
</ol>
<p>La app también te avisa quién no entrena, no carga o se estancó, y podés usar el panel en el celular o en la compu.</p>

<h2>Cuánto cuesta</h2>
<p>Es un precio fijo en pesos, sin costo extra por alumno, e incluye todo Premium para vos. Lo probás gratis 10 días. Los precios están en la <a href="../#coach">sección para entrenadores</a> de la página principal.</p>
`,
        cta: { title: 'Probá el modo Coach gratis 10 días', text: 'Armá la rutina de un alumno, mandale el link y mirá cómo se ve de los dos lados. Sin tarjeta para la prueba. Si tenés dudas, escribinos a <a href="mailto:berserkermod3@gmail.com">berserkermod3@gmail.com</a>.', btn: 'Empezar la prueba gratis →', extra: { href: '../#coach', label: 'Ver precios' } },
    },
];
