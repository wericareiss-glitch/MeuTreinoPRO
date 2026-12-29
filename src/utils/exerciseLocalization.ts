/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Language, useI18n } from './i18n';

interface LocalizedExercisePair {
  en: string;
  es: string;
}

/**
 * Tradução completa dos 130 exercícios oficiais do catálogo para EN e ES.
 * O nome canônico em PT-BR continua sendo a chave de histórico/PRs/sync,
 * garantindo compatibilidade total ao alternar idioma.
 */
const EXERCISE_NAME_TRANSLATIONS: Record<string, LocalizedExercisePair> = {
  // Quadríceps
  'Agachamento Hack Guiado': { en: 'Hack Squat Machine', es: 'Sentadilla Hack en Máquina' },
  'Leg Press 45°': { en: '45° Leg Press', es: 'Prensa de Piernas 45°' },
  'Cadeira Extensora': { en: 'Seated Leg Extension', es: 'Extensión de Cuádriceps en Máquina' },
  'Agachamento Livre com Barra (High Bar)': { en: 'Barbell Back Squat (High Bar)', es: 'Sentadilla Libre con Barra (Barra Alta)' },
  'Agachamento Frontal com Barra': { en: 'Barbell Front Squat', es: 'Sentadilla Frontal con Barra' },
  'Agachamento Búlgaro com Halteres': { en: 'Dumbbell Bulgarian Split Squat', es: 'Sentadilla Búlgara con Mancuernas' },
  'Agachamento Guiado no Smith': { en: 'Smith Machine Squat', es: 'Sentadilla en Máquina Smith' },
  'Leg Press Horizontal Unilateral': { en: 'Single-Leg Horizontal Leg Press', es: 'Prensa Horizontal Unilateral' },
  'Leg Press Horizontal (Máquina de Placas)': { en: 'Horizontal Leg Press (Pin-Loaded)', es: 'Prensa Horizontal (Máquina de Placas)' },
  'Agachamento Hack Invertido (Reverse Hack)': { en: 'Reverse Hack Squat', es: 'Sentadilla Hack Invertida' },
  'Pendulum Squat (Máquina Pêndulo)': { en: 'Pendulum Squat Machine', es: 'Sentadilla Péndulo en Máquina' },
  'Passada / Avanço com Halteres': { en: 'Dumbbell Walking Lunges', es: 'Zancadas con Mancuernas' },
  'Poliquin Step-Down com Halteres': { en: 'Dumbbell Poliquin Step-Down', es: 'Poliquin Step-Down con Mancuernas' },
  'Afundo com Pé Dianteiro Elevado': { en: 'Front-Foot Elevated Split Squat', es: 'Zancada con Pie Delantero Elevado' },
  'Sissy Squat Guiado / Banco Romano': { en: 'Supported Sissy Squat / Roman Bench', es: 'Sentadilla Sissy Guiada / Banco Romano' },

  // Posteriores / Isquiotibiais
  'Cadeira Flexora Sentada': { en: 'Seated Leg Curl', es: 'Curl Femoral Sentado' },
  'Mesa Flexora Deitada': { en: 'Lying Leg Curl', es: 'Curl Femoral Acostado' },
  'Flexora Vertical Unilateral em Pé': { en: 'Standing Single-Leg Curl', es: 'Curl Femoral de Pie Unilateral' },
  'Cadeira Flexora Unilateral': { en: 'Single-Leg Seated Curl', es: 'Curl Femoral Sentado Unilateral' },
  'Stiff com Barra Olímpica': { en: 'Barbell Stiff-Leg Deadlift', es: 'Peso Muerto Piernas Rígidas con Barra' },
  'RDL / Levantamento Terra Romeno com Halteres': { en: 'Dumbbell Romanian Deadlift (RDL)', es: 'Peso Muerto Rumano (RDL) con Mancuernas' },
  'Levantamento Terra Romeno (RDL) com Barra Olímpica': { en: 'Barbell Romanian Deadlift (RDL)', es: 'Peso Muerto Rumano (RDL) con Barra' },
  'Stiff / RDL Guiado no Smith': { en: 'Smith Machine RDL / Stiff-Leg Deadlift', es: 'Peso Muerto Rumano (RDL) en Smith' },
  'Stiff / RDL Unilateral com Halter (B-Stance)': { en: 'B-Stance Dumbbell RDL', es: 'RDL Unilateral con Mancuerna (B-Stance)' },
  'Levantamento Terra Convencional com Barra': { en: 'Conventional Barbell Deadlift', es: 'Peso Muerto Convencional con Barra' },
  'Levantamento Terra Sumô com Barra Olímpica': { en: 'Sumo Barbell Deadlift', es: 'Peso Muerto Sumo con Barra Olímpica' },
  'Levantamento Terra com Barra Hexagonal (Trap Bar)': { en: 'Trap Bar Deadlift', es: 'Peso Muerto con Barra Hexagonal' },
  'Flexão de Pernas Unilateral na Polia Baixa': { en: 'Low-Cable Single-Leg Curl', es: 'Curl Femoral Unilateral en Polea Baja' },
  'Good Morning com Barra Olímpica': { en: 'Barbell Good Morning', es: 'Buenos Días con Barra Olímpica' },
  'Flexão Nórdica de Isquiotibiais': { en: 'Nordic Hamstring Curl', es: 'Curl Nórdico de Isquiotibiales' },

  // Glúteos
  'Elevação Pélvica / Hip Thrust com Barra': { en: 'Barbell Hip Thrust', es: 'Hip Thrust / Empuje de Cadera con Barra' },
  'Elevação Pélvica Guiada no Smith Machine': { en: 'Smith Machine Hip Thrust', es: 'Hip Thrust en Máquina Smith' },
  'Elevação Pélvica na Máquina Articulada': { en: 'Hip Thrust Machine', es: 'Hip Thrust en Máquina Articulada' },
  'Cadeira Abdutora Sentada (Máquina)': { en: 'Seated Hip Abduction Machine', es: 'Abducción de Cadera en Máquina' },
  'Cadeira Adutora na Máquina': { en: 'Seated Hip Adduction Machine', es: 'Aducción de Cadera en Máquina' },
  'Glúteo Coice na Polia Baixa com Caneleira': { en: 'Cable Glute Kickback', es: 'Patada de Glúteo en Polea Baja' },
  'Glúteo Coice na Máquina Articulada': { en: 'Glute Kickback Machine', es: 'Patada de Glúteo en Máquina' },
  'Extensão de Quadril no Banco Romano 45° (Foco Glúteo)': { en: '45° Back Extension (Glute Bias)', es: 'Extensión de Cadera 45° (Enfoque Glúteo)' },
  'Afundo Reverso no Smith com Step (Déficit)': { en: 'Deficit Smith Machine Reverse Lunge', es: 'Zancada Inversa en Smith con Déficit' },
  'Subida no Banco com Halteres (Step-Up)': { en: 'Dumbbell Step-Up', es: 'Subida al Banco con Mancuernas' },
  'Pull-Through na Polia Baixa com Corda': { en: 'Low-Cable Rope Pull-Through', es: 'Pull-Through en Polea Baja con Cuerda' },
  'Abdução de Quadril em Pé na Polia Baixa': { en: 'Standing Cable Hip Abduction', es: 'Abducción de Cadera de Pie en Polea' },
  'Elevação Pélvica Unilateral com Halter': { en: 'Single-Leg Dumbbell Hip Thrust', es: 'Hip Thrust Unilateral con Mancuerna' },

  // Panturrilhas
  'Panturrilha em Pé na Máquina / Smith': { en: 'Standing Calf Raise (Machine / Smith)', es: 'Elevación de Gemelos de Pie (Máquina / Smith)' },
  'Panturrilha Sentado na Máquina com Anilha (Sóleo)': { en: 'Seated Calf Raise (Soleus)', es: 'Elevación de Gemelos Sentado (Sóleo)' },
  'Panturrilha no Leg Press 45°': { en: '45° Leg Press Calf Press', es: 'Gemelos en Prensa 45°' },
  'Panturrilha no Hack Machine': { en: 'Hack Machine Calf Raise', es: 'Gemelos en Máquina Hack' },
  'Panturrilha no Leg Press Horizontal (Placas)': { en: 'Horizontal Leg Press Calf Press', es: 'Gemelos en Prensa Horizontal' },
  'Panturrilha Unilateral no Step com Halter': { en: 'Single-Leg Dumbbell Calf Raise', es: 'Gemelos Unilateral con Mancuerna' },
  'Panturrilha Inclinada a 90° (Donkey Calf Raise)': { en: 'Donkey Calf Raise', es: 'Elevación de Gemelos Tipo Burro' },
  'Elevação de Tibial Anterior (Parede ou Máquina)': { en: 'Tibialis Raise (Wall or Machine)', es: 'Elevación de Tibial Anterior' },

  // Peitoral
  'Supino Reto com Barra Olímpica': { en: 'Barbell Flat Bench Press', es: 'Press de Banca Plano con Barra' },
  'Supino Reto com Halteres': { en: 'Dumbbell Flat Bench Press', es: 'Press de Banca Plano con Mancuernas' },
  'Supino Inclinado com Barra Olímpica (30°-45°)': { en: 'Incline Barbell Bench Press (30°–45°)', es: 'Press Inclinado con Barra (30°–45°)' },
  'Supino Inclinado com Halteres (30°)': { en: 'Incline Dumbbell Bench Press (30°)', es: 'Press Inclinado con Mancuernas (30°)' },
  'Supino Inclinado Guiado no Smith (30°)': { en: 'Incline Smith Machine Press (30°)', es: 'Press Inclinado en Smith (30°)' },
  'Supino Reto na Máquina Articulada (Hammer Strength)': { en: 'Plate-Loaded Chest Press Machine', es: 'Press de Pecho en Máquina Articulada' },
  'Supino Inclinado Convergente na Máquina': { en: 'Converging Incline Chest Press Machine', es: 'Press Inclinado Convergente en Máquina' },
  'Supino Declinado na Máquina ou Barra': { en: 'Decline Bench Press (Machine or Barbell)', es: 'Press Declinado en Máquina o Barra' },
  'Voador / Peck Deck na Máquina': { en: 'Pec Deck Machine Fly', es: 'Aperturas en Máquina Peck Deck' },
  'Crossover na Polia Média / Baixa': { en: 'Mid / Low-Cable Chest Crossover', es: 'Cruce de Poleas Media / Baja' },
  'Crossover da Polia Baixa para Alta': { en: 'Low-to-High Cable Fly', es: 'Cruce de Poleas de Baja a Alta' },
  'Crucifixo Reto com Halteres no Banco': { en: 'Flat Dumbbell Chest Fly', es: 'Aperturas Planas con Mancuernas' },
  'Crucifixo Inclinado com Halteres (30°)': { en: 'Incline Dumbbell Chest Fly (30°)', es: 'Aperturas Inclinadas con Mancuernas (30°)' },
  'Paralelas com Tronco Inclinado (Dips)': { en: 'Chest Dips (Forward Lean)', es: 'Fondos en Paralelas (Enfoque Pecho)' },
  'Floor Press com Halteres no Solo': { en: 'Dumbbell Floor Press', es: 'Floor Press con Mancuernas' },

  // Costas
  'Puxada Frontal Aberta (Pulley Tradicional)': { en: 'Wide-Grip Lat Pulldown', es: 'Jalón al Pecho Agarre Abierto' },
  'Puxada Frontal com Triângulo / Pegada Neutra': { en: 'Neutral-Grip Lat Pulldown', es: 'Jalón al Pecho con Triángulo (Neutro)' },
  'Barra Fixa Pronada / Graviton': { en: 'Pull-Up / Assisted Pull-Up', es: 'Dominadas Pronadas / Asistidas' },
  'Chin-Up / Barra Fixa com Pegada Supinada': { en: 'Chin-Up (Supinated Grip)', es: 'Dominadas Supinas (Chin-Up)' },
  'Remada Baixa Sentada no Cabo com Triângulo': { en: 'Seated Cable Row (V-Bar)', es: 'Remo Sentado en Polea Baja con Triángulo' },
  'Remada Curvada com Barra (Pronada ou Supinada)': { en: 'Bent-Over Barbell Row', es: 'Remo Inclinado con Barra' },
  'Remada Serrote Unilateral com Halter no Banco': { en: 'Single-Arm Dumbbell Row', es: 'Remo Unilateral con Mancuerna en Banco' },
  'Remada com Apoio no Peito (Máquina ou Halter)': { en: 'Chest-Supported Row (Machine or Dumbbell)', es: 'Remo con Apoyo al Pecho' },
  'Remada Cavalinho (Barra T) com Apoio ou Livre': { en: 'T-Bar Row', es: 'Remo en Barra T' },
  'Puxada Unilateral na Polia Alta (Foco Dorsal Ilíaco)': { en: 'Single-Arm High-Cable Lat Pulldown', es: 'Jalón Unilateral en Polea Alta' },
  'Pulldown / Pullover na Polia Alta com Barra ou Corda': { en: 'Straight-Arm Cable Pulldown', es: 'Pullover en Polea Alta con Barra o Cuerda' },
  'Pullover no Banco com Halter': { en: 'Dumbbell Pullover', es: 'Pullover en Banco con Mancuerna' },
  'Remada Seal Row no Banco Alto com Halteres': { en: 'Dumbbell Seal Row', es: 'Remo Seal Row con Mancuernas' },
  'Encolhimento de Ombros com Barra ou Halteres': { en: 'Barbell / Dumbbell Shrugs', es: 'Encogimientos de Hombros' },

  // Ombros
  'Desenvolvimento Militar em Pé com Barra (OHP)': { en: 'Standing Barbell Overhead Press (OHP)', es: 'Press Militar de Pie con Barra (OHP)' },
  'Desenvolvimento com Halteres no Banco 75°': { en: 'Seated Dumbbell Shoulder Press (75°)', es: 'Press de Hombros con Mancuernas (75°)' },
  'Desenvolvimento de Ombros na Máquina Articulada': { en: 'Machine Shoulder Press', es: 'Press de Hombros en Máquina' },
  'Desenvolvimento Frontal Sentado no Smith': { en: 'Seated Smith Machine Shoulder Press', es: 'Press de Hombros Sentado en Smith' },
  'Desenvolvimento Arnold com Halteres': { en: 'Dumbbell Arnold Press', es: 'Press Arnold con Mancuernas' },
  'Elevação Lateral com Halteres em Pé': { en: 'Standing Dumbbell Lateral Raise', es: 'Elevaciones Laterales con Mancuernas' },
  'Elevação Lateral na Polia (Cabo na Altura do Joelho)': { en: 'Cable Lateral Raise (Knee-Height)', es: 'Elevación Lateral en Polea' },
  'Elevação Lateral na Máquina (Apoio nos Cotovelos)': { en: 'Lateral Raise Machine', es: 'Elevación Lateral en Máquina' },
  'Elevação Lateral Deitado de Lado no Banco Inclinado': { en: 'Incline Side-Lying Lateral Raise', es: 'Elevación Lateral Acostado en Banco Inclinado' },
  'Elevação Frontal com Halteres ou Polia': { en: 'Front Raise (Dumbbell or Cable)', es: 'Elevación Frontal con Mancuernas o Polea' },
  'Remada Alta Pegada Aberta (Cabo ou Barra)': { en: 'Wide-Grip Upright Row', es: 'Remo al Mentón Agarre Abierto' },
  'Rotação Externa de Ombro na Polia (Manguito Rotador)': { en: 'Cable External Shoulder Rotation', es: 'Rotación Externa de Hombro en Polea' },

  // Posterior de Ombro
  'Crucifixo Invertido no Peck Deck / Máquina': { en: 'Reverse Pec Deck Machine', es: 'Pájaros Invertidos en Máquina Peck Deck' },
  'Face Pull na Polia com Corda': { en: 'Rope Cable Face Pull', es: 'Face Pull en Polea con Cuerda' },
  'Crucifixo Invertido Cruzado nos Cabos (Polia Alta/Média)': { en: 'Cross-Cable Rear Delt Fly', es: 'Aperturas Posteriores Cruzadas en Polea' },
  'Crucifixo Invertido com Halteres no Banco Inclinado': { en: 'Incline Dumbbell Rear Delt Fly', es: 'Pájaros con Mancuernas en Banco Inclinado' },
  'Abdução Horizontal Unilateral na Polia': { en: 'Single-Arm Cable Rear Delt Fly', es: 'Abducción Horizontal Unilateral en Polea' },
  'Remada Aberta no Banco Inclinado (Cotovelos a 90°)': { en: 'Incline High-Elbow Rear Delt Row', es: 'Remo Abierto en Banco Inclinado (90°)' },

  // Tríceps
  'Tríceps Pulley com Corda na Polia Alta': { en: 'Cable Rope Triceps Pushdown', es: 'Extensión de Tríceps en Polea con Cuerda' },
  'Tríceps Pulley com Barra V ou Reta': { en: 'V-Bar / Straight-Bar Triceps Pushdown', es: 'Extensión de Tríceps en Polea con Barra' },
  'Tríceps Testa com Barra W no Banco Reto': { en: 'EZ-Bar Skull Crusher', es: 'Press Francés con Barra Z (Rompecráneos)' },
  'Tríceps Testa com Halteres no Banco Reto': { en: 'Dumbbell Skull Crusher', es: 'Press Francés con Mancuernas' },
  'Tríceps Francês na Polia Alta com Corda (Overhead)': { en: 'Overhead Cable Rope Triceps Extension', es: 'Extensión de Tríceps sobre la Cabeza en Polea' },
  'Tríceps Francês com Halter Sentado': { en: 'Seated Overhead Dumbbell Extension', es: 'Copa de Tríceps Sentado con Mancuerna' },
  'Supino Fechado com Barra Olímpica (Close Grip Bench)': { en: 'Close-Grip Barbell Bench Press', es: 'Press de Banca Agarre Cerrado' },
  'Tríceps Mergulho na Máquina Sentado': { en: 'Seated Triceps Dip Machine', es: 'Fondos de Tríceps en Máquina' },
  'Extensão de Tríceps Cruzada nos Cabos (Cross-Body)': { en: 'Cross-Body Cable Triceps Extension', es: 'Extensión Cruzada de Tríceps en Polea' },
  'Tríceps Coice na Polia Baixa ou com Halter': { en: 'Triceps Kickback (Cable or Dumbbell)', es: 'Patada de Tríceps (Polea o Mancuerna)' },

  // Bíceps
  'Rosca Direta com Barra W ou Reta em Pé': { en: 'Standing EZ-Bar / Barbell Curl', es: 'Curl de Bíceps con Barra Z o Recta' },
  'Rosca no Banco Inclinado a 60° com Halteres': { en: 'Incline Dumbbell Curl (60°)', es: 'Curl Inclinado con Mancuernas (60°)' },
  'Rosca Scott na Máquina Articulada': { en: 'Preacher Curl Machine', es: 'Curl Predicador en Máquina' },
  'Rosca Scott no Banco com Barra W': { en: 'EZ-Bar Preacher Curl', es: 'Curl Predicador con Barra Z' },
  'Rosca Martelo com Halteres em Pé': { en: 'Standing Dumbbell Hammer Curl', es: 'Curl Martillo con Mancuernas' },
  'Rosca Martelo na Polia Baixa com Corda': { en: 'Low-Cable Rope Hammer Curl', es: 'Curl Martillo en Polea Baja con Cuerda' },
  'Rosca na Polia Baixa Atrás do Corpo (Bayesian Curl)': { en: 'Behind-the-Back Cable Curl (Bayesian)', es: 'Curl en Polea Detrás del Cuerpo (Bayesian)' },
  'Rosca Concentrada Unilateral Sentado': { en: 'Seated Concentration Curl', es: 'Curl Concentrado Sentado' },
  'Rosca Spider no Banco Inclinado com Halteres ou Barra': { en: 'Spider Curl (Dumbbell or Barbell)', es: 'Curl Araña en Banco Inclinado' },
  'Rosca Hércules na Polia Alta Dupla': { en: 'High-Cable Double Biceps Curl', es: 'Curl Hércules en Polea Alta Doble' },
  'Rosca Zottman com Halteres': { en: 'Dumbbell Zottman Curl', es: 'Curl Zottman con Mancuernas' },
  'Rosca Inversa com Barra W ou Halteres (Pronada)': { en: 'Reverse-Grip Curl (EZ-Bar or Dumbbell)', es: 'Curl Invertido (Agarre Prono)' },
  'Rosca de Punho no Banco com Barra ou Halteres': { en: 'Wrist Curl (Barbell or Dumbbell)', es: 'Curl de Muñeca con Barra o Mancuernas' },

  // Core / Abdômen
  'Abdominal na Máquina Articulada com Carga': { en: 'Weighted Machine Ab Crunch', es: 'Abdominales en Máquina con Peso' },
  'Crunch Abdominal Ajoelhado na Polia Alta': { en: 'Kneeling High-Cable Ab Crunch', es: 'Crunch Abdominal en Polea Alta de Rodillas' },
  'Elevação de Pernas na Cadeira Romana / Suspenso': { en: 'Hanging / Captain’s Chair Leg Raise', es: 'Elevación de Piernas Colgado / Silla Romana' },
  'Crunch no Banco Declinado com Halter ou Anilha': { en: 'Weighted Decline Bench Crunch', es: 'Crunch en Banco Declinado con Peso' },
  'Roda Abdominal no Solo (Ab Wheel Rollout)': { en: 'Ab Wheel Rollout', es: 'Rueda Abdominal (Ab Wheel)' },
  'Pallof Press Anti-Rotação na Polia Média': { en: 'Cable Pallof Press (Anti-Rotation)', es: 'Pallof Press Anti-Rotación en Polea' },
  'Rotação de Tronco / Lenha na Polia (Woodchopper)': { en: 'Cable Woodchopper', es: 'Leñador / Rotación de Tronco en Polea' },
  'Prancha Abdominal no Solo com Carga (RKC)': { en: 'Weighted RKC Plank', es: 'Plancha Abdominal con Carga (RKC)' },
  'Abdominal Oblíquo Lateral na Polia Alta': { en: 'High-Cable Side Crunch (Obliques)', es: 'Abdominal Oblicuo Lateral en Polea' },
};

export function localizeExerciseName(name: string, language: Language): string {
  if (!name || language === 'pt') return name;
  const entry = EXERCISE_NAME_TRANSLATIONS[name];
  if (!entry) return name;
  return language === 'en' ? entry.en : entry.es;
}

export function useLocalizedExerciseName(name: string): string {
  const { language } = useI18n();
  return localizeExerciseName(name, language);
}
