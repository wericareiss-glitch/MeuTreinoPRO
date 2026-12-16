/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MuscleGroup, WorkoutItem } from '../types/workout';
import { getCurrentLanguage, Language, pickLang } from './i18n';

export interface MobilityExercise {
  id: string;
  name: string;
  targetJoint: string; // Ex: "Ombros & Cápsula Glenoumeral", "Quadril & Tornozelos"
  targetMuscles: string;
  durationSeconds: number; // Ex: 45
  repsOrTimeText: string; // Ex: "10 rotações cada lado" ou "45 segundos"
  cue: string;
  benefits: string;
  iconType: 'shoulder' | 'hip' | 'spine' | 'ankle' | 'wrist' | 'fullbody';
}

export interface JointWarmupRoutine {
  title: string;
  description: string;
  totalDurationMinutes: number; // 3 a 5
  totalExercises: number;
  exercises: MobilityExercise[];
  primaryJoints: string[];
}

function getMobilityCatalog(lang: Language): Record<string, MobilityExercise> {
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
  return {
    // --- OMBROS / CINTURA ESCAPULAR ---
    shoulder_cars: {
      id: 'shoulder_cars',
      name: L(
        'Rotações Articulares Controladas de Ombro (CARs)',
        'Controlled Shoulder Articular Rotations (CARs)',
        'Rotaciones Articulares Controladas de Hombro (CARs)'
      ),
      targetJoint: L(
        'Articulação Glenoumeral & Escapulotorácica',
        'Glenohumeral & Scapulothoracic Joint',
        'Articulación Glenohumeral y Escapulotorácica'
      ),
      targetMuscles: L(
        'Deltoides, Manguito Rotador, Trapézio',
        'Deltoids, Rotator Cuff, Trapezius',
        'Deltoides, Manguito Rotador, Trapecio'
      ),
      durationSeconds: 45,
      repsOrTimeText: L(
        '5 rotações amplas para frente e 5 para trás por braço',
        '5 wide forward circles and 5 backward per arm',
        '5 rotaciones amplias hacia adelante y 5 hacia atrás por brazo'
      ),
      cue: L(
        'Mantenha o tronco estável sem girar as costelas. Faça o maior círculo possível com a ponta dos dedos, raspando a orelha.',
        'Keep your torso braced without flaring your ribs. Trace the largest possible circle with your fingertips brushing past your ear.',
        'Mantén el torso estable sin girar las costillas. Haz el círculo más amplio posible con la punta de los dedos rozando la oreja.'
      ),
      benefits: L(
        'Lubrifica a cápsula articular com líquido sinovial e desperta os estabilizadores do manguito.',
        'Lubricates the joint capsule with synovial fluid and wakes up rotator cuff stabilizers.',
        'Lubrica la cápsula articular con líquido sinovial y activa los estabilizadores del manguito.'
      ),
      iconType: 'shoulder',
    },
    scapular_wall_slides: {
      id: 'scapular_wall_slides',
      name: L(
        'Deslizamento Escapular na Parede (Wall Slides)',
        'Scapular Wall Slides',
        'Deslizamiento Escapular en Pared (Wall Slides)'
      ),
      targetJoint: L(
        'Escápulas & Coluna Torácica',
        'Scapulae & Thoracic Spine',
        'Escápulas y Columna Torácica'
      ),
      targetMuscles: L(
        'Serrátil Anterior, Trapézio Inferior',
        'Serratus Anterior, Lower Trapezius',
        'Serrato Anterior, Trapecio Inferior'
      ),
      durationSeconds: 45,
      repsOrTimeText: L(
        '10 repetições lentas com pausa no topo',
        '10 slow reps with a pause at the top',
        '10 repeticiones lentas con pausa arriba'
      ),
      cue: L(
        'Costas e cotovelos encostados na parede. Deslize os braços em formato de "W" para "Y" sem arquear a lombar.',
        'Keep your back and elbows against the wall. Slide your arms from a "W" into a "Y" without arching your lower back.',
        'Espalda y codos apoyados en la pared. Desliza los brazos de forma de "W" a "Y" sin arquear la lumbar.'
      ),
      benefits: L(
        'Previne impacto no ombro durante supino e desenvolvimento, restaurando o ritmo escapuloumeral.',
        'Prevents shoulder impingement during presses by restoring smooth scapulohumeral rhythm.',
        'Previene pinzamientos de hombro en press de banca y militar, restaurando el ritmo escapulohumeral.'
      ),
      iconType: 'shoulder',
    },
    doorway_chest_dynamic: {
      id: 'doorway_chest_dynamic',
      name: L(
        'Abertura Torácica e Peitoral Dinâmica',
        'Dynamic Chest & Thoracic Opener',
        'Apertura Torácica y Pectoral Dinámica'
      ),
      targetJoint: L(
        'Esternoclavicular & Ombro Anterior',
        'Sternoclavicular & Anterior Shoulder',
        'Esternoclavicular y Hombro Anterior'
      ),
      targetMuscles: L(
        'Peitoral Maior, Peitoral Menor, Bíceps Braquial',
        'Pectoralis Major, Pectoralis Minor, Biceps',
        'Pectoral Mayor, Pectoral Menor, Bíceps Braquial'
      ),
      durationSeconds: 40,
      repsOrTimeText: L(
        '12 pulsações dinâmicas e suaves',
        '12 gentle dynamic pulses',
        '12 pulsaciones dinámicas suaves'
      ),
      cue: L(
        'Cotovelos a 90 graus no batente ou parede. Projete o peito suavemente para frente respirando fundo, sem forçar.',
        'Place elbows at 90 degrees on a doorway or wall. Gently lean your chest forward with deep breaths without forcing the stretch.',
        'Codos a 90 grados en el marco o pared. Proyecta el pecho suavemente hacia adelante respirando profundo, sin forzar.'
      ),
      benefits: L(
        'Aumenta a flexibilidade ativa do peitoral para maior amplitude no supino e crucifixo.',
        'Improves active chest mobility for deeper range of motion in presses and flyes.',
        'Aumenta la flexibilidad activa del pectoral para mayor rango en press y aperturas.'
      ),
      iconType: 'shoulder',
    },

    // --- COLUNA / DORSAL / CORE ---
    cat_cow_thoracic: {
      id: 'cat_cow_thoracic',
      name: L(
        'Gato-Camelo Torácico (Cat-Cow Dinâmico)',
        'Dynamic Thoracic Cat-Cow',
        'Gato-Camello Torácico (Cat-Cow Dinámico)'
      ),
      targetJoint: L(
        'Coluna Torácica e Lombar',
        'Thoracic & Lumbar Spine',
        'Columna Torácica y Lumbar'
      ),
      targetMuscles: L(
        'Eretores da Espinha, Latíssimo, Abdômen',
        'Spinal Erectors, Lats, Abdominals',
        'Erectores Espinales, Dorsal, Abdomen'
      ),
      durationSeconds: 45,
      repsOrTimeText: L(
        '8 a 10 ciclos respiratórios fluidos',
        '8 to 10 smooth breathing cycles',
        '8 a 10 ciclos respiratorios fluidos'
      ),
      cue: L(
        'Em quatro apoios, expire arredondando a coluna puxando o queixo ao peito. Inspire expandindo o peitoral para frente.',
        'On all fours, exhale while rounding your spine and tucking your chin. Inhale as you open your chest forward.',
        'En cuadrupedia, exhala redondeando la columna llevando el mentón al pecho. Inhala expandiendo el pecho hacia adelante.'
      ),
      benefits: L(
        'Descomprime os discos vertebrais e solta a rigidez nas costas antes de puxadas, remadas ou agachamentos.',
        'Decompresses spinal segments and eases back stiffness before rows, pulldowns, or squats.',
        'Descomprime los discos vertebrales y libera la rigidez de la espalda antes de tirones, remos o sentadillas.'
      ),
      iconType: 'spine',
    },
    thoracic_rotations: {
      id: 'thoracic_rotations',
      name: L(
        'Rotação Torácica em 4 Apoios (Thread the Needle)',
        'Quadruped Thoracic Rotation (Thread the Needle)',
        'Rotación Torácica en 4 Apoyos (Thread the Needle)'
      ),
      targetJoint: L(
        'Coluna Torácica & Cintura Escapular',
        'Thoracic Spine & Shoulder Girdle',
        'Columna Torácica y Cintura Escapular'
      ),
      targetMuscles: L(
        'Romboides, Grande Dorsal, Oblíquos',
        'Rhomboids, Lats, Obliques',
        'Romboides, Dorsal Ancho, Oblicuos'
      ),
      durationSeconds: 45,
      repsOrTimeText: L(
        '6 rotações lentas por lado',
        '6 slow rotations per side',
        '6 rotaciones lentas por lado'
      ),
      cue: L(
        'Uma mão na nuca, aponte o cotovelo para o teto acompanhando com o olhar. Retorne passando por baixo do tronco.',
        'Place one hand behind your head, point your elbow toward the ceiling following with your eyes, then rotate gently back under your torso.',
        'Con una mano detrás de la nuca, apunta el codo al techo siguiendo con la mirada y regresa pasando por debajo del torso.'
      ),
      benefits: L(
        'Restaura a rotação da caixa torácica, eliminando sobrecarga compensatória na coluna lombar.',
        'Restores rib-cage rotation and reduces compensatory stress on the lower back.',
        'Restaura la rotación torácica y elimina la sobrecarga compensatoria en la zona lumbar.'
      ),
      iconType: 'spine',
    },
    dead_hang_dynamic: {
      id: 'dead_hang_dynamic',
      name: L(
        'Descompressão Escapular Ativa (Depressão & Elevação)',
        'Active Scapular Decompression (Scapular Pulls)',
        'Descompresión Escapular Activa (Depresión y Elevación)'
      ),
      targetJoint: L(
        'Glenoumeral & Cintura Escapular',
        'Glenohumeral & Shoulder Girdle',
        'Glenohumeral y Cintura Escapular'
      ),
      targetMuscles: L(
        'Dorsal, Antebraços, Manguito',
        'Lats, Forearms, Rotator Cuff',
        'Dorsal, Antebrazos, Manguito'
      ),
      durationSeconds: 40,
      repsOrTimeText: L(
        '8 a 10 ativações escapulares lentas',
        '8 to 10 slow scapular depressions',
        '8 a 10 activaciones escapulares lentas'
      ),
      cue: L(
        'Pendure-se em uma barra ou segure em apoio alto. Puxe os ombros para longe das orelhas (depressão) e solte devagar.',
        'Hang from a bar or hold a high support. Pull your shoulders down away from your ears and release with control.',
        'Cuélgate de una barra o apoyo alto. Lleva los hombros lejos de las orejas (depresión) y suelta despacio.'
      ),
      benefits: L(
        'Espaçamento subacromial imediato e aquecimento da empunhadura.',
        'Opens subacromial space immediately and warms up grip and lat engagement.',
        'Aumenta el espacio subacromial al instante y calienta el agarre.'
      ),
      iconType: 'spine',
    },

    // --- QUADRIL / MEMBROS INFERIORES ---
    hip_90_90_rotations: {
      id: 'hip_90_90_rotations',
      name: L('Transições de Quadril 90/90', '90/90 Hip Transitions', 'Transiciones de Cadera 90/90'),
      targetJoint: L(
        'Articulação Coxofemoral (Acetábulo)',
        'Hip Joint (Acetabulum)',
        'Articulación Coxofemoral (Cadera)'
      ),
      targetMuscles: L(
        'Glúteo Médio, Piriforme, Rotadores Profundos',
        'Glute Medius, Piriformis, Deep Hip Rotators',
        'Glúteo Medio, Piriforme, Rotadores Profundos'
      ),
      durationSeconds: 45,
      repsOrTimeText: L(
        '8 trocas suaves de lado',
        '8 smooth side-to-side switches',
        '8 cambios suaves de lado'
      ),
      cue: L(
        'Sentado com pernas a 90 graus no chão, gire os joelhos de um lado para o outro mantendo o peito erguido.',
        'Sit with both legs bent at 90 degrees on the floor and rotate your knees side to side while keeping your chest tall.',
        'Sentado con las piernas a 90 grados en el suelo, gira las rodillas de un lado a otro manteniendo el pecho erguido.'
      ),
      benefits: L(
        'Aquece a rotação interna e externa do fêmur, essencial para agachar fundo sem pinçamento no quadril.',
        'Warms internal and external hip rotation, key for deep squats without hip pinching.',
        'Calienta la rotación interna y externa de cadera, esencial para bajar profundo sin pinzamientos.'
      ),
      iconType: 'hip',
    },
    world_greatest_stretch: {
      id: 'world_greatest_stretch',
      name: L(
        'O Maior Alongamento do Mundo (Passada com Rotação)',
        "World's Greatest Stretch (Lunge + Rotation)",
        'El Mejor Estiramiento del Mundo (Zancada con Rotación)'
      ),
      targetJoint: L(
        'Quadril, Tornozelo e Coluna Torácica',
        'Hip, Ankle & Thoracic Spine',
        'Cadera, Tobillo y Columna Torácica'
      ),
      targetMuscles: L(
        'Psoas, Isquiotibiais, Glúteos, Peitoral',
        'Hip Flexors, Hamstrings, Glutes, Chest',
        'Psoas, Isquiotibiales, Glúteos, Pectoral'
      ),
      durationSeconds: 60,
      repsOrTimeText: L(
        '5 repetições fluidas por lado',
        '5 fluid reps per side',
        '5 repeticiones fluidas por lado'
      ),
      cue: L(
        'Dê um passo longo à frente em afundo, apoie a mão oposta no chão e gire o braço do mesmo lado para o teto.',
        'Step into a long lunge, plant the opposite hand on the floor, and rotate your inside arm up toward the ceiling.',
        'Da un paso largo al frente en zancada, apoya la mano contraria en el suelo y gira el otro brazo hacia el techo.'
      ),
      benefits: L(
        'Ativa simultaneamente tornozelo, flexores do quadril e torácica em cadeia cinética fechada.',
        'Mobilizes ankles, hip flexors, and thoracic spine simultaneously in one closed-chain flow.',
        'Activa a la vez tobillo, flexores de cadera y columna torácica en cadena cinética cerrada.'
      ),
      iconType: 'fullbody',
    },
    deep_squat_prying: {
      id: 'deep_squat_prying',
      name: L(
        'Agachamento Profundo com Abertura de Joelhos (Squat Pry)',
        'Deep Squat Pry',
        'Sentadilla Profunda con Apertura de Rodillas (Squat Pry)'
      ),
      targetJoint: L(
        'Quadris, Joelhos e Tornozelos',
        'Hips, Knees & Ankles',
        'Caderas, Rodillas y Tobillos'
      ),
      targetMuscles: L(
        'Adutores, Glúteos, Tendão Patelar, Tibial',
        'Adductors, Glutes, Patellar Tendon, Tibialis',
        'Aductores, Glúteos, Tendón Rotuliano, Tibial'
      ),
      durationSeconds: 45,
      repsOrTimeText: L(
        '40 a 45 segundos explorando os limites no fundo',
        '40 to 45 seconds exploring bottom-position mobility',
        '40 a 45 segundos explorando el rango en el fondo'
      ),
      cue: L(
        'Agache no ponto mais baixo confortável, coloque cotovelos dentro dos joelhos e empurre suavemente para fora respirando fundo.',
        'Drop into a comfortable deep squat, place elbows inside your knees, and gently press outward while breathing deeply.',
        'Baja a una sentadilla profunda cómoda, coloca los codos por dentro de las rodillas y empuja suavemente hacia afuera respirando profundo.'
      ),
      benefits: L(
        'Aumenta a profundidade natural do agachamento e prepara o tendão patelar para altas cargas.',
        'Improves natural squat depth and primes the patellar tendon for heavy lower-body loading.',
        'Aumenta la profundidad natural de la sentadilla y prepara el tendón rotuliano para cargas pesadas.'
      ),
      iconType: 'hip',
    },
    ankle_dorsiflexion_dynamic: {
      id: 'ankle_dorsiflexion_dynamic',
      name: L(
        'Mobilidade de Tornozelo em Dorsiflexão (Parede/Afundo)',
        'Dynamic Ankle Dorsiflexion (Knee-to-Wall)',
        'Movilidad de Tobillo en Dorsiflexión (Pared/Zancada)'
      ),
      targetJoint: L('Talocrural (Tornozelo)', 'Talocrural (Ankle)', 'Talocrural (Tobillo)'),
      targetMuscles: L(
        'Gastrocnêmio, Sóleo, Tendão de Aquiles',
        'Gastrocnemius, Soleus, Achilles Tendon',
        'Gastrocnemio, Sóleo, Tendón de Aquiles'
      ),
      durationSeconds: 45,
      repsOrTimeText: L(
        '10 pulsações de avanço de joelho por perna',
        '10 knee-drive pulses per leg',
        '10 pulsaciones de avance de rodilla por pierna'
      ),
      cue: L(
        'A 8cm da parede em posição de passada, projete o joelho à frente passando da ponta dos dedos sem levantar o calcanhar do chão.',
        'In a split stance ~8cm from a wall, drive your front knee past your toes while keeping your heel flat on the floor.',
        'A unos 8 cm de la pared en zancada, proyecta la rodilla hacia adelante pasando la punta del pie sin despegar el talón.'
      ),
      benefits: L(
        'Elimina o colapso dos joelhos (valgo dinâmico) e impede que o calcanhar saia do chão em agachamentos e leg press.',
        'Prevents knee collapse and heel lift during squats and leg presses.',
        'Evita el valgo dinámico de rodilla e impide que el talón se despegue en sentadillas y prensa.'
      ),
      iconType: 'ankle',
    },
    leg_swings_dynamic: {
      id: 'leg_swings_dynamic',
      name: L(
        'Balanço Pendular Dinâmico de Pernas (Frontal & Lateral)',
        'Dynamic Leg Swings (Front & Lateral)',
        'Balanceo Dinámico de Piernas (Frontal y Lateral)'
      ),
      targetJoint: L('Coxofemoral', 'Hip Joint', 'Coxofemoral'),
      targetMuscles: L(
        'Isquiotibiais, Quadríceps, Adutores',
        'Hamstrings, Quads, Adductors',
        'Isquiotibiales, Cuádriceps, Aductores'
      ),
      durationSeconds: 40,
      repsOrTimeText: L(
        '10 balanços frontais e 10 laterais por perna',
        '10 front and 10 lateral swings per leg',
        '10 balanceos frontales y 10 laterales por pierna'
      ),
      cue: L(
        'Apoie uma mão firme na parede e balance a perna de forma controlada, aumentando a amplitude progressivamente.',
        'Hold a wall for support and swing your leg smoothly, gradually increasing range of motion.',
        'Apoya una mano firme en la pared y balancea la pierna de forma controlada, ampliando el rango poco a poco.'
      ),
      benefits: L(
        'Elongação balística segura das fibras musculares antes de exercícios de força.',
        'Safely warms muscle fibers dynamically before lower-body strength lifts.',
        'Activación dinámica segura de las fibras musculares antes de ejercicios de fuerza.'
      ),
      iconType: 'hip',
    },

    // --- BRAÇOS E PUNHOS ---
    wrist_circles_flexion: {
      id: 'wrist_circles_flexion',
      name: L('Descompressão e Ondas de Punho', 'Wrist Decompression & Waves', 'Descompresión y Ondas de Muñeca'),
      targetJoint: L('Radiocarpal e Ulna', 'Radiocarpal & Ulna', 'Radiocarpiana y Cúbito'),
      targetMuscles: L(
        'Flexores e Extensores dos Dedos',
        'Wrist Flexors & Extensors',
        'Flexores y Extensores de Muñeca'
      ),
      durationSeconds: 30,
      repsOrTimeText: L(
        '15 círculos em cada sentido com dedos entrelaçados',
        '15 figure-8 circles each way with fingers interlocked',
        '15 círculos en cada sentido con dedos entrelazados'
      ),
      cue: L(
        'Entrelace os dedos e trace o símbolo do infinito com os punhos sem aplicar força excessiva.',
        'Interlock your fingers and draw smooth figure-eights with your wrists without forcing pressure.',
        'Entrelaza los dedos y dibuja el símbolo del infinito con las muñecas sin aplicar fuerza excesiva.'
      ),
      benefits: L(
        'Previne dor e epicondilite em pegadas pesadas, barras e roscas.',
        'Helps prevent wrist and elbow discomfort during heavy grips, barbells, and curls.',
        'Previene molestias y epicondilitis en agarres pesados, barras y curls.'
      ),
      iconType: 'wrist',
    },
  };
}

/**
 * Gera automaticamente uma rotina de 3 a 5 minutos de mobilidade articular
 * personalizada com base nos exercícios programados para a sessão ativa.
 */
export function generateJointWarmupRoutine(
  workoutItems: WorkoutItem[],
  customTitle?: string,
  lang: Language = getCurrentLanguage()
): JointWarmupRoutine {
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
  const catalog = getMobilityCatalog(lang);

  const muscleSet = new Set<MuscleGroup>();
  workoutItems.forEach((item) => {
    if (item.muscleKey) muscleSet.add(item.muscleKey);
  });

  const hasLower = 
    muscleSet.has('quadriceps') || 
    muscleSet.has('hamstrings') || 
    muscleSet.has('glutes') || 
    muscleSet.has('calves');

  const hasPush = 
    muscleSet.has('chest') || 
    muscleSet.has('shoulders') || 
    muscleSet.has('triceps');

  const hasPull = 
    muscleSet.has('back') || 
    muscleSet.has('biceps') || 
    muscleSet.has('rear_delts');

  const selectedExercises: MobilityExercise[] = [];
  const primaryJoints: string[] = [];

  // 1. Treino Exclusivo ou Dominante de Pernas (Legs / Lower)
  if (hasLower && !hasPush && !hasPull) {
    primaryJoints.push(
      L('Quadris', 'Hips', 'Caderas'),
      L('Tornozelos', 'Ankles', 'Tobillos'),
      L('Joelhos', 'Knees', 'Rodillas'),
      L('Lombar', 'Lower Back', 'Lumbar')
    );
    selectedExercises.push(
      catalog.ankle_dorsiflexion_dynamic,
      catalog.hip_90_90_rotations,
      catalog.world_greatest_stretch,
      catalog.deep_squat_prying,
      catalog.cat_cow_thoracic
    );
  }
  // 2. Treino de Empurrar (Push / Peito / Ombros)
  else if (hasPush && !hasLower && !hasPull) {
    primaryJoints.push(
      L('Ombros (Glenoumeral)', 'Shoulders (Glenohumeral)', 'Hombros (Glenohumeral)'),
      L('Escápulas', 'Scapulae', 'Escápulas'),
      L('Coluna Torácica', 'Thoracic Spine', 'Columna Torácica'),
      L('Punhos', 'Wrists', 'Muñecas')
    );
    selectedExercises.push(
      catalog.shoulder_cars,
      catalog.scapular_wall_slides,
      catalog.doorway_chest_dynamic,
      catalog.thoracic_rotations,
      catalog.wrist_circles_flexion
    );
  }
  // 3. Treino de Puxar (Pull / Costas / Bíceps)
  else if (hasPull && !hasLower && !hasPush) {
    primaryJoints.push(
      L('Cintura Escapular', 'Shoulder Girdle', 'Cintura Escapular'),
      L('Coluna Torácica', 'Thoracic Spine', 'Columna Torácica'),
      L('Ombros', 'Shoulders', 'Hombros'),
      L('Punhos', 'Wrists', 'Muñecas')
    );
    selectedExercises.push(
      catalog.cat_cow_thoracic,
      catalog.thoracic_rotations,
      catalog.dead_hang_dynamic,
      catalog.shoulder_cars,
      catalog.wrist_circles_flexion
    );
  }
  // 4. Treino Superior Completo (Upper)
  else if (hasPush && hasPull && !hasLower) {
    primaryJoints.push(
      L('Ombros', 'Shoulders', 'Hombros'),
      L('Escápulas', 'Scapulae', 'Escápulas'),
      L('Torácica', 'Thoracic Spine', 'Torácica'),
      L('Cotovelos & Punhos', 'Elbows & Wrists', 'Codos y Muñecas')
    );
    selectedExercises.push(
      catalog.shoulder_cars,
      catalog.scapular_wall_slides,
      catalog.cat_cow_thoracic,
      catalog.thoracic_rotations,
      catalog.doorway_chest_dynamic
    );
  }
  // 5. Treino de Corpo Inteiro (Full Body / Híbrido)
  else {
    primaryJoints.push(
      L('Cadeia Articular Global', 'Full Joint Chain', 'Cadena Articular Global'),
      L('Quadril', 'Hips', 'Cadera'),
      L('Ombros', 'Shoulders', 'Hombros'),
      L('Tornozelos', 'Ankles', 'Tobillos')
    );
    selectedExercises.push(
      catalog.world_greatest_stretch,
      catalog.hip_90_90_rotations,
      catalog.shoulder_cars,
      catalog.cat_cow_thoracic,
      catalog.deep_squat_prying
    );
  }

  // Garantir entre 4 e 5 exercícios (3 a 4.5 minutos no total)
  const totalSeconds = selectedExercises.reduce((acc, ex) => acc + ex.durationSeconds, 0);
  const totalDurationMinutes = Math.round((totalSeconds / 60) * 10) / 10;

  return {
    title: customTitle || L('Aquecimento Articular Específico', 'Targeted Joint Warm-Up', 'Calentamiento Articular Específico'),
    description: L(
      `Rotina sinovial projetada para as articulações que receberão carga nesta sessão (${primaryJoints.join(', ')}).`,
      `Joint warm-up tailored for the joints loaded in this session (${primaryJoints.join(', ')}).`,
      `Rutina articular diseñada para las articulaciones que recibirán carga en esta sesión (${primaryJoints.join(', ')}).`
    ),
    totalDurationMinutes,
    totalExercises: selectedExercises.length,
    exercises: selectedExercises,
    primaryJoints,
  };
}
