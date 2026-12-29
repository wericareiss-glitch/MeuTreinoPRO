/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { getPreferredScrollBehavior } from '../../utils/mobileInput';
import { computeCenteredCardIndex, computeTargetScrollLeft } from './carouselMath';
import { RoutineViewMode, RoutineVisualEntry } from './types';

interface UseRoutineCarouselParams {
  viewMode: RoutineViewMode;
  routinesLength: number;
  filteredEntries: RoutineVisualEntry[];
  onSelectRoutineId: (routineId: string) => void;
}

export function useRoutineCarousel({
  viewMode,
  routinesLength,
  filteredEntries,
  onSelectRoutineId,
}: UseRoutineCarouselParams) {
  const outerListRef = useRef<HTMLDivElement>(null);
  const carouselContainerRef = useRef<HTMLDivElement>(null);

  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(896, Math.max(320, window.innerWidth - 32)) : 360
  );
  const [currentVisibleIdx, setCurrentVisibleIdx] = useState<number>(0);
  const currentIdxRef = useRef<number>(0);
  const programmaticScrollLockUntilRef = useRef<number>(0);

  // Mede dinamicamente a largura do container do carrossel horizontal (inclusive ao alternar para Carrossel)
  useEffect(() => {
    if (viewMode !== 'carousel') return;
    const el = carouselContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateWidth());
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [routinesLength, viewMode]);

  // Calcula largura responsiva de cada card no carrossel horizontal
  const itemWidth = useMemo(() => {
    if (filteredEntries.length === 1) {
      return Math.min(containerWidth, 520);
    }
    if (containerWidth < 640) {
      return Math.max(276, containerWidth - 28);
    }
    if (containerWidth < 860) {
      return Math.floor(containerWidth * 0.64);
    }
    return Math.floor(containerWidth / 2);
  }, [containerWidth, filteredEntries.length]);

  const scrollToRoutineIndex = useCallback(
    (targetIdx: number) => {
      if (filteredEntries.length === 0) return;
      const clampedIdx = Math.max(0, Math.min(filteredEntries.length - 1, targetIdx));
      currentIdxRef.current = clampedIdx;
      setCurrentVisibleIdx(clampedIdx);
      const scrollBehavior = getPreferredScrollBehavior();
      programmaticScrollLockUntilRef.current =
        Date.now() + (scrollBehavior === 'smooth' ? 750 : 120);

      const selectedEntry = filteredEntries[clampedIdx];
      if (selectedEntry) {
        onSelectRoutineId(selectedEntry.routine.id);
      }

      if (outerListRef.current) {
        const targetLeft = computeTargetScrollLeft({
          targetIdx: clampedIdx,
          containerWidth,
          itemWidth,
          itemCount: filteredEntries.length,
        });
        outerListRef.current.scrollTo({
          left: targetLeft,
          behavior: scrollBehavior,
        });
      }
    },
    [filteredEntries, itemWidth, containerWidth, onSelectRoutineId]
  );

  // Garante índice válido quando filtros reduzem a quantidade de treinos
  useEffect(() => {
    if (filteredEntries.length === 0) {
      currentIdxRef.current = 0;
      setCurrentVisibleIdx(0);
      return;
    }
    if (currentIdxRef.current >= filteredEntries.length) {
      const clamped = filteredEntries.length - 1;
      currentIdxRef.current = clamped;
      setCurrentVisibleIdx(clamped);
    }
  }, [filteredEntries.length]);

  const handlePrevCard = useCallback(() => {
    scrollToRoutineIndex(currentIdxRef.current - 1);
  }, [scrollToRoutineIndex]);

  const handleNextCard = useCallback(() => {
    scrollToRoutineIndex(currentIdxRef.current + 1);
  }, [scrollToRoutineIndex]);

  const handleCarouselScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (Date.now() < programmaticScrollLockUntilRef.current) {
        return;
      }
      const nextIdx = computeCenteredCardIndex({
        scrollLeft: e.currentTarget.scrollLeft,
        containerWidth,
        itemWidth,
        itemCount: filteredEntries.length,
      });
      if (nextIdx !== currentIdxRef.current) {
        currentIdxRef.current = nextIdx;
        setCurrentVisibleIdx(nextIdx);
      }
    },
    [containerWidth, itemWidth, filteredEntries.length]
  );

  const handleUserCarouselInteraction = useCallback(() => {
    programmaticScrollLockUntilRef.current = 0;
  }, []);

  return {
    outerListRef,
    carouselContainerRef,
    itemWidth,
    currentVisibleIdx,
    scrollToRoutineIndex,
    handlePrevCard,
    handleNextCard,
    handleCarouselScroll,
    handleUserCarouselInteraction,
  };
}
