/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { MuscleGroup } from '../../types/workout';
import { AnatomyViewSide, MUSCLE_DEFAULT_VIEW } from '../../utils/exerciseAnatomy';
import { useI18n } from '../../utils/i18n';

interface AnatomicalMuscleMapProps {
  primaryMuscle: MuscleGroup;
  secondaryMuscles?: MuscleGroup[];
  /** 'dual' renders Front & Back side by side; 'primary-only' renders only the primary view */
  mode?: 'dual' | 'primary-only';
  size?: 'sm' | 'md' | 'lg';
  showLabels?: boolean;
  showLegend?: boolean;
  interactive?: boolean;
  className?: string;
}

type MuscleActivation = 'primary' | 'secondary' | 'idle';

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { single: string; dual: string }> = {
  sm: { single: 'w-[76px] h-[142px]', dual: 'w-[72px] h-[136px]' },
  md: { single: 'w-[126px] h-[236px]', dual: 'w-[116px] sm:w-[132px] h-[218px] sm:h-[248px]' },
  lg: { single: 'w-[148px] h-[278px]', dual: 'w-[132px] sm:w-[152px] h-[248px] sm:h-[286px]' },
};

interface MuscleStyleResult {
  fill: string;
  stroke: string;
  strokeWidth: number;
  fillOpacity: number;
}

function getMusclePaint(activation: MuscleActivation, isHovered: boolean): MuscleStyleResult {
  if (activation === 'primary') {
    return {
      fill: 'var(--anatomy-primary-fill)',
      stroke: 'var(--anatomy-primary-stroke)',
      strokeWidth: isHovered ? 1.5 : 1.05,
      fillOpacity: isHovered ? 1 : 0.92,
    };
  }
  if (activation === 'secondary') {
    return {
      fill: 'var(--anatomy-secondary-fill)',
      stroke: 'var(--anatomy-secondary-stroke)',
      strokeWidth: isHovered ? 1.35 : 0.95,
      fillOpacity: isHovered ? 0.96 : 0.78,
    };
  }
  return {
    fill: 'var(--anatomy-muscle-idle)',
    stroke: 'var(--anatomy-muscle-idle-stroke)',
    strokeWidth: 0.75,
    fillOpacity: isHovered ? 0.9 : 0.72,
  };
}

interface BodySvgProps {
  side: AnatomyViewSide;
  getActivation: (muscle: MuscleGroup) => MuscleActivation;
  hoveredMuscle: MuscleGroup | null;
  interactive: boolean;
  onSelectMuscle: (muscle: MuscleGroup | null) => void;
  ariaLabel: string;
  svgClassName: string;
  getMuscleName: (muscle: MuscleGroup) => string;
}

const BodySilhouetteSvg: React.FC<BodySvgProps> = ({
  side,
  getActivation,
  hoveredMuscle,
  interactive,
  onSelectMuscle,
  ariaLabel,
  svgClassName,
  getMuscleName,
}) => {
  const muscleProps = (muscle: MuscleGroup) => {
    const activation = getActivation(muscle);
    const isHovered = interactive && hoveredMuscle === muscle;
    const paint = getMusclePaint(activation, isHovered);

    return {
      fill: paint.fill,
      fillOpacity: paint.fillOpacity,
      stroke: paint.stroke,
      strokeWidth: paint.strokeWidth,
      strokeLinejoin: 'round' as const,
      strokeLinecap: 'round' as const,
      className: interactive
        ? 'transition-colors duration-150 cursor-pointer'
        : 'transition-colors duration-150',
      onMouseEnter: interactive ? () => onSelectMuscle(muscle) : undefined,
      onMouseLeave: interactive ? () => onSelectMuscle(null) : undefined,
      onClick: interactive
        ? (e: React.MouseEvent) => {
            e.stopPropagation();
            onSelectMuscle(hoveredMuscle === muscle ? null : muscle);
          }
        : undefined,
      'data-muscle': muscle,
      'data-activation': activation,
    };
  };

  if (side === 'front') {
    return (
      <svg
        viewBox="0 0 180 340"
        className={svgClassName}
        role="img"
        aria-label={ariaLabel}
      >
        {/* Base Athletic Silhouette Outline (Front) */}
        <g
          fill="var(--anatomy-silhouette-fill)"
          stroke="var(--anatomy-silhouette-stroke)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        >
          {/* Head & Neck */}
          <ellipse cx="90" cy="24" rx="13.5" ry="17" />
          <path d="M82 39 L80 54 L66 61 L114 61 L100 54 L98 39 Z" />

          {/* Torso & Pelvis Base */}
          <path d="M64 61 L48 66 C42 71 39 82 40 94 L35 128 L27 166 L21 182 C20 186 24 191 27 190 L33 176 L41 168 L51 134 L57 104 L62 126 L65 154 L59 178 C57 194 58 224 63 252 L61 278 C60 296 65 312 67 322 L62 330 C61 333 67 334 74 333 L79 326 L80 318 L84 268 L87 254 L89 190 L91 190 L93 254 L96 268 L100 318 L101 326 L106 333 C113 334 119 333 118 330 L113 322 C115 312 120 296 119 278 L117 252 C122 224 123 194 121 178 L115 154 L118 126 L123 104 L129 134 L139 168 L147 176 L153 190 C156 191 160 186 159 182 L153 166 L145 128 L140 94 C141 82 138 71 132 66 L116 61 Z" />
        </g>

        {/* Neutral Forearms & Knees Detail */}
        <g
          fill="var(--anatomy-muscle-idle)"
          fillOpacity="0.45"
          stroke="var(--anatomy-muscle-idle-stroke)"
          strokeWidth="0.65"
        >
          {/* Forearms */}
          <path d="M39 134 L49 134 L41 167 L31 166 Z" />
          <path d="M141 134 L131 134 L139 167 L149 166 Z" />
          {/* Kneecaps */}
          <ellipse cx="74" cy="256" rx="7" ry="6" />
          <ellipse cx="106" cy="256" rx="7" ry="6" />
        </g>

        {/* SHOULDERS — Anterior & Lateral Deltoids */}
        <g {...muscleProps('shoulders')}>
          <title>{getMuscleName('shoulders')}</title>
          <path d="M62 63 C51 64 43 72 41 86 C41 93 45 98 51 97 C55 93 58 84 62 72 Z" />
          <path d="M118 63 C129 64 137 72 139 86 C139 93 135 98 129 97 C125 93 122 84 118 72 Z" />
        </g>

        {/* CHEST — Pectoralis Major (Left & Right) */}
        <g {...muscleProps('chest')}>
          <title>{getMuscleName('chest')}</title>
          <path d="M63 66 C71 65 82 67 88 72 L88 103 C79 107 66 105 59 98 C57 89 59 76 63 66 Z" />
          <path d="M117 66 C109 65 98 67 92 72 L92 103 C101 107 114 105 121 98 C123 89 121 76 117 66 Z" />
        </g>

        {/* BICEPS — Left & Right */}
        <g {...muscleProps('biceps')}>
          <title>{getMuscleName('biceps')}</title>
          <path d="M43 96 C49 95 54 98 55 106 L51 131 C46 133 41 131 39 124 L41 103 Z" />
          <path d="M137 96 C131 95 126 98 125 106 L129 131 C134 133 139 131 141 124 L139 103 Z" />
        </g>

        {/* ABS — Rectus Abdominis + Obliques */}
        <g {...muscleProps('abs')}>
          <title>{getMuscleName('abs')}</title>
          {/* Upper Abs */}
          <rect x="76" y="108" width="12.5" height="14" rx="4" />
          <rect x="91.5" y="108" width="12.5" height="14" rx="4" />
          {/* Mid Abs */}
          <rect x="76.5" y="124.5" width="12" height="14" rx="4" />
          <rect x="91.5" y="124.5" width="12" height="14" rx="4" />
          {/* Lower Abs */}
          <path d="M77.5 141 L88.5 141 L88.5 162 C82 161 78.5 155 77.5 141 Z" />
          <path d="M102.5 141 L91.5 141 L91.5 162 C98 161 101.5 155 102.5 141 Z" />
          {/* Obliques */}
          <path d="M64 108 C69 110 73 113 73.5 122 L74 152 C68 148 65 138 64 108 Z" />
          <path d="M116 108 C111 110 107 113 106.5 122 L106 152 C112 148 115 138 116 108 Z" />
        </g>

        {/* QUADRICEPS — Vastus Lateralis, Rectus Femoris & VMO */}
        <g {...muscleProps('quadriceps')}>
          <title>{getMuscleName('quadriceps')}</title>
          {/* Left Leg */}
          <path d="M62 178 C67 175 72 176 74 182 L72 246 C66 244 61 232 60 212 C59 197 60 185 62 178 Z" />
          <path d="M75 182 C79 180 83 183 84 191 L82 246 C78 248 75 247 73 245 Z" />
          <path d="M84.5 198 C87 204 88 218 87 238 C86 245 83.5 248 81 247 L83 218 Z" />
          {/* Right Leg */}
          <path d="M118 178 C113 175 108 176 106 182 L108 246 C114 244 119 232 120 212 C121 197 120 185 118 178 Z" />
          <path d="M105 182 C101 180 97 183 96 191 L98 246 C102 248 105 247 107 245 Z" />
          <path d="M95.5 198 C93 204 92 218 93 238 C94 245 96.5 248 99 247 L97 218 Z" />
        </g>

        {/* CALVES (Anterior view: Tibialis & Gastroc Sweep) */}
        <g {...muscleProps('calves')}>
          <title>{getMuscleName('calves')}</title>
          <path d="M66 268 C70 266 75 267 77 274 L75 313 C70 312 66 302 64 288 C63 279 64 272 66 268 Z" />
          <path d="M78 273 C81 275 83 283 81 298 L77 311 Z" />
          <path d="M114 268 C110 266 105 267 103 274 L105 313 C110 312 114 302 116 288 C117 279 116 272 114 268 Z" />
          <path d="M102 273 C99 275 97 283 99 298 L103 311 Z" />
        </g>
      </svg>
    );
  }

  // BACK VIEW
  return (
    <svg
      viewBox="0 0 180 340"
      className={svgClassName}
      role="img"
      aria-label={ariaLabel}
    >
      {/* Base Athletic Silhouette Outline (Back) */}
      <g
        fill="var(--anatomy-silhouette-fill)"
        stroke="var(--anatomy-silhouette-stroke)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      >
        {/* Head & Neck */}
        <ellipse cx="90" cy="24" rx="13.5" ry="17" />
        <path d="M82 39 L80 54 L66 61 L114 61 L100 54 L98 39 Z" />

        {/* Torso, Arms, Legs Base */}
        <path d="M64 61 L48 66 C42 71 39 82 40 94 L35 128 L27 166 L21 182 C20 186 24 191 27 190 L33 176 L41 168 L51 134 L57 104 L62 126 L65 154 L59 178 C57 194 58 224 63 252 L61 278 C60 296 65 312 67 322 L62 330 C61 333 67 334 74 333 L79 326 L80 318 L84 268 L87 254 L89 194 L91 194 L93 254 L96 268 L100 318 L101 326 L106 333 C113 334 119 333 118 330 L113 322 C115 312 120 296 119 278 L117 252 C122 224 123 194 121 178 L115 154 L118 126 L123 104 L129 134 L139 168 L147 176 L153 190 C156 191 160 186 159 182 L153 166 L145 128 L140 94 C141 82 138 71 132 66 L116 61 Z" />
      </g>

      {/* Neutral Forearms */}
      <g
        fill="var(--anatomy-muscle-idle)"
        fillOpacity="0.45"
        stroke="var(--anatomy-muscle-idle-stroke)"
        strokeWidth="0.65"
      >
        <path d="M39 134 L49 134 L41 167 L31 166 Z" />
        <path d="M141 134 L131 134 L139 167 L149 166 Z" />
      </g>

      {/* SHOULDERS — Lateral Deltoid Edge */}
      <g {...muscleProps('shoulders')}>
        <title>{getMuscleName('shoulders')}</title>
        <path d="M53 66 C46 69 41 77 40 88 C41 93 44 95 47 94 C48 84 50 74 53 66 Z" />
        <path d="M127 66 C134 69 139 77 140 88 C139 93 136 95 133 94 C132 84 130 74 127 66 Z" />
      </g>

      {/* REAR DELTS — Posterior Deltoids */}
      <g {...muscleProps('rear_delts')}>
        <title>{getMuscleName('rear_delts')}</title>
        <path d="M54 66 C60 65 65 69 66 78 C64 87 57 93 49 93 C49 84 50 74 54 66 Z" />
        <path d="M126 66 C120 65 115 69 114 78 C116 87 123 93 131 93 C131 84 130 74 126 66 Z" />
      </g>

      {/* BACK — Trapezius, Latissimus Dorsi & Erector Spinae */}
      <g {...muscleProps('back')}>
        <title>{getMuscleName('back')}</title>
        {/* Trapezius (Upper & Mid Diamond) */}
        <path d="M82 49 L98 49 L115 65 C109 78 100 94 90 118 C80 94 71 78 65 65 Z" />
        {/* Left Lat */}
        <path d="M64 88 C68 85 74 91 81 107 L85 130 C77 137 71 142 66 146 C62 128 57 109 58 95 Z" />
        {/* Right Lat */}
        <path d="M116 88 C112 85 106 91 99 107 L95 130 C103 137 109 142 114 146 C118 128 123 109 122 95 Z" />
        {/* Spinal Erectors (Lower Back) */}
        <path d="M77 128 L88 124 L88 156 L73 154 Z" />
        <path d="M103 128 L92 124 L92 156 L107 154 Z" />
      </g>

      {/* TRICEPS — Lateral & Long Head */}
      <g {...muscleProps('triceps')}>
        <title>{getMuscleName('triceps')}</title>
        <path d="M43 96 C49 94 55 98 56 108 L51 132 C46 133 40 131 38 123 L40 103 Z" />
        <path d="M137 96 C131 94 125 98 124 108 L129 132 C134 133 140 131 142 123 L140 103 Z" />
      </g>

      {/* GLUTES — Gluteus Maximus & Medius */}
      <g {...muscleProps('glutes')}>
        <title>{getMuscleName('glutes')}</title>
        <path d="M66 157 C74 156 84 159 88.5 166 L88.5 194 C78 197 65 194 60 185 C58 175 61 163 66 157 Z" />
        <path d="M114 157 C106 156 96 159 91.5 166 L91.5 194 C102 197 115 194 120 185 C122 175 119 163 114 157 Z" />
      </g>

      {/* HAMSTRINGS — Biceps Femoris & Semitendinosus */}
      <g {...muscleProps('hamstrings')}>
        <title>{getMuscleName('hamstrings')}</title>
        {/* Left Leg */}
        <path d="M61 196 C66 199 71 199 74 198 L73 250 C67 248 63 236 61 218 Z" />
        <path d="M75.5 198 C81 198 85 196 87 198 L85 248 C81 250 77 250 74.5 249 Z" />
        {/* Right Leg */}
        <path d="M119 196 C114 199 109 199 106 198 L107 250 C113 248 117 236 119 218 Z" />
        <path d="M104.5 198 C99 198 95 196 93 198 L95 248 C99 250 103 250 105.5 249 Z" />
      </g>

      {/* CALVES — Gastrocnemius (Medial & Lateral Heads) + Soleus */}
      <g {...muscleProps('calves')}>
        <title>{getMuscleName('calves')}</title>
        {/* Left Gastrocnemius */}
        <path d="M65 264 C69 262 72 264 73.5 270 L72.5 301 C67 297 63 288 63 277 C63 271 64 267 65 264 Z" />
        <path d="M75 264 C79 264 82 268 82.5 277 C82.5 288 79 297 74.5 301 Z" />
        <path d="M68 300 L78 300 L76 318 L70 318 Z" />
        {/* Right Gastrocnemius */}
        <path d="M115 264 C111 262 108 264 106.5 270 L107.5 301 C113 297 117 288 117 277 C117 271 116 267 115 264 Z" />
        <path d="M105 264 C101 264 98 268 97.5 277 C97.5 288 101 297 105.5 301 Z" />
        <path d="M112 300 L102 300 L104 318 L110 318 Z" />
      </g>
    </svg>
  );
};

export const AnatomicalMuscleMap: React.FC<AnatomicalMuscleMapProps> = ({
  primaryMuscle,
  secondaryMuscles = [],
  mode = 'dual',
  size = 'md',
  showLabels = true,
  showLegend = false,
  interactive = false,
  className = '',
}) => {
  const { t, tr } = useI18n();
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleGroup | null>(null);

  const secondarySet = useMemo(
    () => new Set<MuscleGroup>(secondaryMuscles.filter((m) => m !== primaryMuscle)),
    [secondaryMuscles, primaryMuscle]
  );

  const getActivation = (muscle: MuscleGroup): MuscleActivation => {
    if (muscle === primaryMuscle) return 'primary';
    if (secondarySet.has(muscle)) return 'secondary';
    return 'idle';
  };

  const getMuscleName = (muscle: MuscleGroup): string => {
    return t.muscles[muscle] || muscle;
  };

  const defaultSide = MUSCLE_DEFAULT_VIEW[primaryMuscle] || 'front';
  const sides: AnatomyViewSide[] =
    mode === 'primary-only' ? [defaultSide] : ['front', 'back'];

  const svgSizeClass =
    mode === 'primary-only' ? SIZE_CLASSES[size].single : SIZE_CLASSES[size].dual;

  const inspectedMuscle = hoveredMuscle;
  const inspectedRole = inspectedMuscle ? getActivation(inspectedMuscle) : null;

  return (
    <div className={`flex flex-col items-center ${className}`}>
      <div
        className={`flex items-center justify-center ${
          mode === 'dual' ? 'gap-4 sm:gap-7' : ''
        }`}
      >
        {sides.map((side) => {
          const sideLabel =
            side === 'front'
              ? tr('Frontal', 'Front', 'Frontal')
              : tr('Posterior', 'Back', 'Posterior');
          const isPrimarySide = side === defaultSide;

          return (
            <div key={side} className="flex flex-col items-center gap-1.5">
              <BodySilhouetteSvg
                side={side}
                getActivation={getActivation}
                hoveredMuscle={hoveredMuscle}
                interactive={interactive}
                onSelectMuscle={setHoveredMuscle}
                ariaLabel={`${sideLabel} — ${getMuscleName(primaryMuscle)}`}
                svgClassName={`${svgSizeClass} select-none overflow-visible`}
                getMuscleName={getMuscleName}
              />
              {showLabels && (
                <span
                  className={`text-[11px] font-semibold ${
                    isPrimarySide ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {sideLabel}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Interactive hover/tap readout (only renders a quiet single line when inspecting) */}
      {interactive && inspectedMuscle && (
        <div className="mt-2 text-xs text-slate-300 flex items-center gap-1.5 animate-fadeIn">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor:
                inspectedRole === 'primary'
                  ? 'var(--anatomy-primary-fill)'
                  : inspectedRole === 'secondary'
                  ? 'var(--anatomy-secondary-fill)'
                  : 'var(--anatomy-muscle-idle-stroke)',
            }}
          />
          <span className="font-semibold text-white">{getMuscleName(inspectedMuscle)}</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-slate-400">
            {inspectedRole === 'primary'
              ? tr('Músculo principal', 'Primary muscle', 'Músculo principal')
              : inspectedRole === 'secondary'
              ? tr('Sinergista', 'Synergist', 'Sinergista')
              : tr('Estabilizador / inativo', 'Inactive', 'Inactivo')}
          </span>
        </div>
      )}

      {/* Clean inline semantic legend */}
      {showLegend && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: 'var(--anatomy-primary-fill)' }}
            />
            <span className="font-medium text-slate-200">
              {tr('Principal', 'Primary', 'Principal')}
            </span>
          </span>
          {secondarySet.size > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: 'var(--anatomy-secondary-fill)' }}
              />
              <span className="font-medium text-slate-300">
                {tr('Sinergistas', 'Synergists', 'Sinergistas')}
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
};
