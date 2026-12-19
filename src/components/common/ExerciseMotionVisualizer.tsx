/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect } from 'react';
import { Exercise } from '../../types/workout';
import { useI18n } from '../../utils/i18n';

import exChestPressImg from '../../assets/images/ex_chest_press_1797703404539.jpg';
import exChestBottomImg from '../../assets/images/ex_chest_bottom_pose_1797704677667.jpg';
import exBackPullImg from '../../assets/images/ex_back_pull_1797703405525.jpg';
import exBackContractImg from '../../assets/images/ex_back_contract_pose_1797704682036.jpg';
import exLegsSquatImg from '../../assets/images/ex_legs_squat_1797703405099.jpg';
import exLegsSquatTopImg from '../../assets/images/ex_squat_standing_pose_1797705508522.jpg';
import exLegsHingeImg from '../../assets/images/ex_legs_hinge_1797703406630.jpg';
import exLegsHingeTopImg from '../../assets/images/ex_legs_hinge_top_1797704184081.jpg';
import exArmsCurlImg from '../../assets/images/ex_arms_curl_1797703407171.jpg';
import exArmsCurlStartImg from '../../assets/images/ex_arms_curl_start_1797704182229.jpg';
import exTricepsStartImg from '../../assets/images/ex_triceps_start_pose_1797705268484.jpg';
import exTricepsPeakImg from '../../assets/images/ex_triceps_peak_pose_1797705270599.jpg';
import exShouldersPressImg from '../../assets/images/ex_shoulders_press_1797703407655.jpg';
import exShouldersTopImg from '../../assets/images/ex_shoulders_top_pose_1797704683139.jpg';
import exRearDeltStartImg from '../../assets/images/ex_reardelt_start_pose_1797704683223.jpg';
import exAbsCrunchStartImg from '../../assets/images/ex_abs_crunch_start_1797705274235.jpg';
import exAbsCrunchPeakImg from '../../assets/images/ex_abs_crunch_peak_1797705273828.jpg';
import exCalvesStartImg from '../../assets/images/ex_calves_bottom_planted_1797705523828.jpg';
import exCalvesPeakImg from '../../assets/images/ex_calves_peak_pose_1797705275553.jpg';

const REAR_DELT_REFERENCE_IMG = '/assets/aistudio/image_db28b107.png';

export type MotionPattern =
  | 'bench_press'
  | 'fly_adduction'
  | 'overhead_press'
  | 'lateral_raise'
  | 'rear_delt_fly'
  | 'horizontal_row'
  | 'vertical_pull'
  | 'squat'
  | 'hinge'
  | 'leg_extension'
  | 'leg_curl'
  | 'calf_raise'
  | 'biceps_curl'
  | 'triceps_extension'
  | 'core_crunch';

export type IllustrationGroup =
  | 'chest'
  | 'back'
  | 'quadriceps'
  | 'posterior_chain'
  | 'calves'
  | 'shoulders'
  | 'rear_delts'
  | 'biceps'
  | 'triceps'
  | 'abs';

/**
 * Classifica qualquer exercício do catálogo (ou customizado) em seu padrão biomecânico exato,
 * respeitando prioritariamente o grupo muscular (`muscleKey`) para evitar conflitos por palavras
 * como "corda", "coice", "crucifixo", "pullover", "paralela" ou "curl".
 */
export function resolveMotionPattern(exercise: Exercise): MotionPattern {
  const text = `${exercise.name || ''} ${exercise.category || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  switch (exercise.muscleKey) {
    case 'chest':
      return /crucifixo|peck|voador|crossover|fly/.test(text) ? 'fly_adduction' : 'bench_press';
    case 'back':
      return /puxada|barra fixa|pulldown|pull.?up|chin.?up|graviton|pullover/.test(text)
        ? 'vertical_pull'
        : 'horizontal_row';
    case 'quadriceps':
      return /extensora|leg extension/.test(text) ? 'leg_extension' : 'squat';
    case 'hamstrings':
      return /flexora|leg curl|flexao de pernas|nordic/.test(text) ? 'leg_curl' : 'hinge';
    case 'glutes':
      return 'hinge';
    case 'calves':
      return 'calf_raise';
    case 'shoulders':
      return /elevacao lateral|lateral raise/.test(text) ? 'lateral_raise' : 'overhead_press';
    case 'rear_delts':
      return 'rear_delt_fly';
    case 'biceps':
      return 'biceps_curl';
    case 'triceps':
      return 'triceps_extension';
    case 'abs':
      return 'core_crunch';
    default:
      break;
  }

  // Fallback seguro para exercícios customizados sem muscleKey válido
  if (/abdom|prancha|plank|crunch|roda|obliquo|core/.test(text)) return 'core_crunch';
  if (/panturrilh|gemeos|soleo|calf|tibial/.test(text)) return 'calf_raise';
  if (/triceps|testa|frances|mergulho|skullcrusher|pushdown/.test(text)) return 'triceps_extension';
  if (/rosca|biceps|scott|martelo/.test(text)) return 'biceps_curl';
  if (/extensora|leg extension/.test(text)) return 'leg_extension';
  if (/flexora|leg curl|nordic/.test(text)) return 'leg_curl';
  if (/face pull|crucifixo invertido|reverse fly|posterior de ombro/.test(text)) return 'rear_delt_fly';
  if (/desenvolvimento|arnold|militar|shoulder press|elevacao lateral|elevacao frontal/.test(text)) {
    return 'overhead_press';
  }
  if (/puxada|barra fixa|pulldown|pull.?up|chin.?up/.test(text)) return 'vertical_pull';
  if (/remada|serrote|cavalinho|row/.test(text)) return 'horizontal_row';
  if (/terra|stiff|rdl|romeno|pelvica|hip thrust|good morning|gluteo/.test(text)) return 'hinge';
  if (/agach|squat|leg press|hack|bulgaro|afundo|passada/.test(text)) return 'squat';
  if (/crucifixo|peck|voador|crossover|fly/.test(text)) return 'fly_adduction';
  return 'bench_press';
}

export interface ExerciseIllustrationAsset {
  group: IllustrationGroup;
  /** Quadro inicial do movimento */
  startSrc: string;
  /** Quadro final / pico do movimento (loop contínuo estilo GIF) */
  endSrc: string;
  /** Espelha horizontalmente o quadro inicial para alinhar o ângulo com o quadro final */
  startFlipX?: boolean;
  captionPt: string;
  captionEn: string;
  captionEs: string;
}

/**
 * Seleciona a ilustração anatômica 3D correspondente ao padrão biomecânico e músculo-alvo.
 */
export function resolveExerciseIllustration(exercise: Exercise): ExerciseIllustrationAsset {
  const pattern = resolveMotionPattern(exercise);

  switch (pattern) {
    case 'bench_press':
    case 'fly_adduction':
      return {
        group: 'chest',
        startSrc: exChestPressImg,
        endSrc: exChestBottomImg,
        captionPt: 'Peitoral & Estabilizadores · Ativação em azul',
        captionEn: 'Pectoralis & Stabilizers · Highlighted in blue',
        captionEs: 'Pectoral y Estabilizadores · Resaltado en azul',
      };
    case 'vertical_pull':
    case 'horizontal_row':
      return {
        group: 'back',
        startSrc: exBackPullImg,
        endSrc: exBackContractImg,
        captionPt: 'Dorsais & Costas · Ativação em azul',
        captionEn: 'Lats & Back · Highlighted in blue',
        captionEs: 'Dorsales y Espalda · Resaltado en azul',
      };
    case 'squat':
    case 'leg_extension':
      return {
        group: 'quadriceps',
        startSrc: exLegsSquatTopImg,
        endSrc: exLegsSquatImg,
        captionPt: 'Quadríceps & Base · Ativação em azul',
        captionEn: 'Quadriceps & Lower Body · Highlighted in blue',
        captionEs: 'Cuádriceps y Piernas · Resaltado en azul',
      };
    case 'hinge':
    case 'leg_curl':
      return {
        group: 'posterior_chain',
        startSrc: exLegsHingeTopImg,
        endSrc: exLegsHingeImg,
        captionPt: 'Posteriores & Glúteos · Ativação em azul',
        captionEn: 'Hamstrings & Glutes · Highlighted in blue',
        captionEs: 'Isquiotibiales y Glúteos · Resaltado en azul',
      };
    case 'calf_raise':
      return {
        group: 'calves',
        startSrc: exCalvesStartImg,
        endSrc: exCalvesPeakImg,
        captionPt: 'Panturrilhas (Gastrocnêmio & Sóleo) · Ativação em azul',
        captionEn: 'Calves (Gastrocnemius & Soleus) · Highlighted in blue',
        captionEs: 'Gemelos y Sóleo · Resaltado en azul',
      };
    case 'biceps_curl':
      return {
        group: 'biceps',
        startSrc: exArmsCurlStartImg,
        endSrc: exArmsCurlImg,
        captionPt: 'Bíceps & Braquial · Ativação em azul',
        captionEn: 'Biceps & Brachialis · Highlighted in blue',
        captionEs: 'Bíceps y Braquial · Resaltado en azul',
      };
    case 'triceps_extension':
      return {
        group: 'triceps',
        startSrc: exTricepsStartImg,
        endSrc: exTricepsPeakImg,
        captionPt: 'Tríceps Braquial · Ativação em azul',
        captionEn: 'Triceps Brachii · Highlighted in blue',
        captionEs: 'Tríceps Braquial · Resaltado en azul',
      };
    case 'rear_delt_fly':
      return {
        group: 'rear_delts',
        startSrc: exRearDeltStartImg,
        endSrc: REAR_DELT_REFERENCE_IMG,
        startFlipX: true,
        captionPt: 'Posterior de Ombro & Trapézio · Ativação em azul',
        captionEn: 'Rear Delts & Upper Back · Highlighted in blue',
        captionEs: 'Deltoides Posterior y Trapecio · Resaltado en azul',
      };
    case 'core_crunch':
      return {
        group: 'abs',
        startSrc: exAbsCrunchStartImg,
        endSrc: exAbsCrunchPeakImg,
        captionPt: 'Abdômen & Core · Ativação em azul',
        captionEn: 'Abs & Core · Highlighted in blue',
        captionEs: 'Abdomen y Core · Resaltado en azul',
      };
    case 'overhead_press':
    case 'lateral_raise':
    default:
      return {
        group: 'shoulders',
        startSrc: exShouldersPressImg,
        endSrc: exShouldersTopImg,
        captionPt: 'Deltoides (Anterior & Lateral) · Ativação em azul',
        captionEn: 'Deltoids (Anterior & Lateral) · Highlighted in blue',
        captionEs: 'Deltoides (Anterior y Lateral) · Resaltado en azul',
      };
  }
}

interface ExerciseMotionVisualizerProps {
  exercise: Exercise;
}

export const ExerciseMotionVisualizer: React.FC<ExerciseMotionVisualizerProps> = ({
  exercise,
}) => {
  const { tr } = useI18n();
  const asset = useMemo(() => resolveExerciseIllustration(exercise), [exercise]);
  const hasLoop = Boolean(asset.endSrc);
  const [activeFrame, setActiveFrame] = useState<0 | 1>(0);

  // Reseta o ciclo ao trocar de exercício
  useEffect(() => {
    setActiveFrame(0);
  }, [exercise.id]);

  // Loop contínuo e natural estilo GIF (pausa automaticamente em segundo plano para economizar bateria)
  useEffect(() => {
    if (!hasLoop) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frameIntervalMs = prefersReducedMotion ? 1800 : 950;

    let interval: ReturnType<typeof setInterval> | null = null;

    const startLoop = () => {
      if (interval !== null) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      interval = setInterval(() => {
        setActiveFrame((prev) => (prev === 0 ? 1 : 0));
      }, frameIntervalMs);
    };

    const stopLoop = () => {
      if (interval !== null) {
        clearInterval(interval);
        interval = null;
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    startLoop();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      stopLoop();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [exercise.id, hasLoop]);

  const caption = tr(asset.captionPt, asset.captionEn, asset.captionEs);
  const flipStartClass = asset.startFlipX ? '-scale-x-100' : '';

  return (
    <div className="w-full space-y-2">
      <div className="relative rounded-2xl bg-white border border-slate-200/80 overflow-hidden shadow-inner">
        <div className="relative w-full h-64 sm:h-72 flex items-center justify-center bg-white overflow-hidden">
          <img
            src={asset.startSrc}
            alt={tr(
              `Demonstração de movimento: ${exercise.name}`,
              `Movement demonstration: ${exercise.name}`,
              `Demostración de movimiento: ${exercise.name}`
            )}
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="async"
            className={`absolute inset-0 w-full h-full object-contain p-2 transition-opacity duration-300 ease-in-out select-none ${flipStartClass} ${
              !hasLoop || activeFrame === 0 ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {asset.endSrc && (
            <img
              src={asset.endSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="async"
              className={`absolute inset-0 w-full h-full object-contain p-2 transition-opacity duration-300 ease-in-out select-none ${
                activeFrame === 1 ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </div>
      </div>

      {/* Legenda limpa do grupo muscular */}
      <div className="flex items-center gap-1.5 px-1 text-[11px] text-slate-400">
        <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
        <span className="truncate font-medium">{caption}</span>
      </div>
    </div>
  );
};
