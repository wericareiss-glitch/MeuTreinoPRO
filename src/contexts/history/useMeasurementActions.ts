/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback } from 'react';
import { BodyMeasurement, UserProfile } from '../../types/workout';
import { ToastOptions } from '../../types/toast';
import { safeStorage } from '../../utils/storage';
import { getCurrentLanguage, pickLang } from '../../utils/i18n';
import {
  recordDeletedTombstone,
  clearDeletedTombstone,
  recordDirtySyncItem,
  clearDirtySyncItem,
} from '../../utils/syncQueue';

export interface PendingCloudDelete {
  timer: ReturnType<typeof setTimeout>;
  flush: () => void;
}

const hasAnyPhotoField = (list: BodyMeasurement[]): boolean =>
  list.some((m) => Boolean(m.photoFront || m.photoBack || m.photoSide));

const hasInlinePhotoData = (list: BodyMeasurement[]): boolean =>
  list.some(
    (m) =>
      Boolean(m.photoFront?.startsWith('data:image/')) ||
      Boolean(m.photoBack?.startsWith('data:image/')) ||
      Boolean(m.photoSide?.startsWith('data:image/'))
  );

export function sortMeasurementsDesc(list: BodyMeasurement[]): BodyMeasurement[] {
  return [...list].sort((a, b) => {
    const timeA = new Date(a.date).getTime() || 0;
    const timeB = new Date(b.date).getTime() || 0;
    if (timeB !== timeA) return timeB - timeA;
    const updA = new Date(a.updatedAt || 0).getTime() || 0;
    const updB = new Date(b.updatedAt || 0).getTime() || 0;
    return updB - updA;
  });
}

interface UseMeasurementActionsParams {
  uid: string | undefined;
  currentUser: UserProfile | null;
  uidRef: React.MutableRefObject<string | undefined>;
  measurementsRef: React.MutableRefObject<BodyMeasurement[]>;
  pendingMeasurementDeletesRef: React.MutableRefObject<Map<string, PendingCloudDelete>>;
  setMeasurements: React.Dispatch<React.SetStateAction<BodyMeasurement[]>>;
  onShowToast: (msg: string, options?: ToastOptions) => void;
}

export function useMeasurementActions({
  uid,
  currentUser,
  uidRef,
  measurementsRef,
  pendingMeasurementDeletesRef,
  setMeasurements,
  onShowToast,
}: UseMeasurementActionsParams) {
  const persistMeasurementsList = useCallback(
    (targetUid: string, list: BodyMeasurement[], itemToSavePhotos?: BodyMeasurement) => {
      if (!hasInlinePhotoData(list)) {
        safeStorage.set(`alex_u_${targetUid}_measurements`, list);
        if (
          itemToSavePhotos &&
          (itemToSavePhotos.photoFront || itemToSavePhotos.photoBack || itemToSavePhotos.photoSide)
        ) {
          void import('../../utils/photoVaultIdb')
            .then(({ saveMeasurementPhotosToIdb }) => saveMeasurementPhotosToIdb(targetUid, itemToSavePhotos))
            .catch(() => {});
        }
        return;
      }
      void import('../../utils/photoVaultIdb')
        .then(({ stripMeasurementsPhotosForStorageSync, saveMeasurementPhotosToIdb }) => {
          const lightweight = stripMeasurementsPhotosForStorageSync(targetUid, list);
          safeStorage.set(`alex_u_${targetUid}_measurements`, lightweight);
          if (itemToSavePhotos) {
            void saveMeasurementPhotosToIdb(targetUid, itemToSavePhotos).catch(() => {});
          }
        })
        .catch(() => {
          safeStorage.set(`alex_u_${targetUid}_measurements`, list);
        });
    },
    []
  );

  const hydrateAndMigrateMeasurements = useCallback(
    (targetUid: string, rawList: BodyMeasurement[]) => {
      const sortedRaw = sortMeasurementsDesc(rawList);
      measurementsRef.current = sortedRaw;
      setMeasurements(sortedRaw);

      if (!hasAnyPhotoField(sortedRaw)) return;

      void import('../../utils/photoVaultIdb')
        .then(({ hydrateMeasurementsSyncFromCache, hydrateMeasurementsWithIdbPhotos }) => {
          if (uidRef.current !== targetUid) return;
          const syncHydrated = hydrateMeasurementsSyncFromCache(targetUid, sortedRaw);
          measurementsRef.current = syncHydrated;
          setMeasurements(syncHydrated);

          return hydrateMeasurementsWithIdbPhotos(targetUid, sortedRaw).then(
            ({ hydrated, strippedForStorage, migratedCount, resolvedFromIdbCount }) => {
              if (uidRef.current !== targetUid) return;
              if (migratedCount > 0) {
                safeStorage.set(`alex_u_${targetUid}_measurements`, strippedForStorage);
              }
              if (resolvedFromIdbCount > 0 || migratedCount > 0) {
                const currentById = new Map(hydrated.map((m) => [m.id, m]));
                const merged = measurementsRef.current.map((curr) => {
                  const resolved = currentById.get(curr.id);
                  if (!resolved) return curr;
                  return {
                    ...curr,
                    photoFront: curr.photoFront?.startsWith('data:image/')
                      ? curr.photoFront
                      : resolved.photoFront,
                    photoBack: curr.photoBack?.startsWith('data:image/')
                      ? curr.photoBack
                      : resolved.photoBack,
                    photoSide: curr.photoSide?.startsWith('data:image/')
                      ? curr.photoSide
                      : resolved.photoSide,
                  };
                });
                measurementsRef.current = merged;
                setMeasurements(merged);
              }
            }
          );
        })
        .catch(() => {});
    },
    [measurementsRef, setMeasurements, uidRef]
  );

  const handleSaveMeasurement = useCallback(
    (item: BodyMeasurement) => {
      if (!uid) return;
      const stampedItem: BodyMeasurement = {
        ...item,
        updatedAt: new Date().toISOString(),
      };
      const prev = measurementsRef.current;
      const existingIdx = prev.findIndex((m) => m.id === stampedItem.id);
      let updated: BodyMeasurement[];
      if (existingIdx >= 0) {
        updated = [...prev];
        updated[existingIdx] = stampedItem;
      } else {
        updated = [stampedItem, ...prev];
      }
      updated = sortMeasurementsDesc(updated);
      measurementsRef.current = updated;
      setMeasurements(updated);
      persistMeasurementsList(uid, updated, stampedItem);

      if (currentUser && !currentUser.isVisitor) {
        recordDirtySyncItem(uid, 'measurements', stampedItem.id);
        void import('../../services/firebase')
          .then(({ syncMeasurementToCloud }) => syncMeasurementToCloud(uid, stampedItem))
          .then((synced) => {
            if (synced) clearDirtySyncItem(uid, 'measurements', stampedItem.id);
          })
          .catch(() => {});
      }
      const lang = getCurrentLanguage();
      onShowToast(
        pickLang(
          lang,
          'Check-in corporal salvo com sucesso!',
          'Body check-in saved successfully!',
          '¡Check-in corporal guardado con éxito!'
        )
      );
    },
    [uid, currentUser, measurementsRef, setMeasurements, onShowToast, persistMeasurementsList]
  );

  const handleDeleteMeasurement = useCallback(
    (id: string) => {
      if (!uid) return;
      const currentList = measurementsRef.current;
      const deletedIndex = currentList.findIndex((m) => m.id === id);
      if (deletedIndex === -1) return;

      const deletedMeasurement = currentList[deletedIndex];
      const deleteUid = uid;
      const isCloudEligible = Boolean(currentUser && !currentUser.isVisitor);

      recordDeletedTombstone(deleteUid, 'measurements', id);
      clearDirtySyncItem(deleteUid, 'measurements', id);
      const updated = currentList.filter((m) => m.id !== id);
      measurementsRef.current = updated;
      setMeasurements(updated);
      persistMeasurementsList(deleteUid, updated);

      const existingPending = pendingMeasurementDeletesRef.current.get(id);
      if (existingPending) {
        clearTimeout(existingPending.timer);
        pendingMeasurementDeletesRef.current.delete(id);
      }

      const flushMeasurementDelete = () => {
        pendingMeasurementDeletesRef.current.delete(id);
        if (deletedMeasurement.photoFront || deletedMeasurement.photoBack || deletedMeasurement.photoSide) {
          void import('../../utils/photoVaultIdb')
            .then(({ deleteMeasurementPhotosFromIdb }) => deleteMeasurementPhotosFromIdb(deleteUid, id))
            .catch(() => {});
        }
        if (isCloudEligible) {
          void import('../../services/firebase')
            .then(({ deleteMeasurementFromCloud }) => deleteMeasurementFromCloud(deleteUid, id))
            .catch(() => {});
        }
      };
      const timer = setTimeout(flushMeasurementDelete, 5500);
      pendingMeasurementDeletesRef.current.set(id, { timer, flush: flushMeasurementDelete });

      const lang = getCurrentLanguage();
      let undoApplied = false;
      onShowToast(
        pickLang(
          lang,
          'Registro de medição removido.',
          'Measurement record removed.',
          'Registro de medición eliminado.'
        ),
        {
          actionLabel: pickLang(lang, 'Desfazer', 'Undo', 'Deshacer'),
          durationMs: 5000,
          onAction: () => {
            if (undoApplied || uidRef.current !== deleteUid) return;
            undoApplied = true;

            const pending = pendingMeasurementDeletesRef.current.get(id);
            if (pending) {
              clearTimeout(pending.timer);
              pendingMeasurementDeletesRef.current.delete(id);
            }

            clearDeletedTombstone(deleteUid, 'measurements', id);

            const latestList = measurementsRef.current;
            if (!latestList.some((m) => m.id === id)) {
              const restoredItem: BodyMeasurement = {
                ...deletedMeasurement,
                updatedAt: new Date().toISOString(),
              };
              const restoredList = sortMeasurementsDesc([restoredItem, ...latestList]);
              measurementsRef.current = restoredList;
              setMeasurements(restoredList);
              persistMeasurementsList(deleteUid, restoredList, restoredItem);

              if (isCloudEligible) {
                recordDirtySyncItem(deleteUid, 'measurements', restoredItem.id);
                void import('../../services/firebase')
                  .then(({ syncMeasurementToCloud }) => syncMeasurementToCloud(deleteUid, restoredItem))
                  .then((synced) => {
                    if (synced) clearDirtySyncItem(deleteUid, 'measurements', restoredItem.id);
                  })
                  .catch(() => {});
              }
            }

            const undoLang = getCurrentLanguage();
            onShowToast(
              pickLang(
                undoLang,
                'Registro de medição restaurado!',
                'Measurement record restored!',
                '¡Registro de medición restaurado!'
              )
            );
          },
        }
      );
    },
    [
      uid,
      currentUser,
      uidRef,
      measurementsRef,
      pendingMeasurementDeletesRef,
      setMeasurements,
      onShowToast,
      persistMeasurementsList,
    ]
  );

  return {
    hydrateAndMigrateMeasurements,
    handleSaveMeasurement,
    handleDeleteMeasurement,
  };
}
