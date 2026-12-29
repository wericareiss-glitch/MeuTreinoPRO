/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Firestore,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  limit,
  orderBy,
  startAfter,
  documentId,
  writeBatch,
  CollectionReference,
  DocumentReference,
  Query,
  QuerySnapshot,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { logger } from '../../utils/logger';

export const FIRESTORE_SESSIONS_LIMIT = 500;
export const FIRESTORE_ROUTINES_LIMIT = 200;
export const FIRESTORE_MEASUREMENTS_LIMIT = 300;
const FIRESTORE_MAX_PAGINATION_PAGES = 25;
const FIRESTORE_BATCH_CHUNK_SIZE = 400;

export function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string } | null)?.code || '';
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('the client is offline') ||
    msg.includes('Failed to get document because the client is offline')
  );
}

/**
 * Lê todos os documentos de uma subcoleção usando paginação determinística por documentId() + startAfter,
 * evitando truncamento silencioso quando tombstones antigos acumulam além de um único limit().
 */
export async function fetchAllSubcollectionDocs(
  colRef: CollectionReference<DocumentData>,
  pageSize: number = 250
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const allDocs: QueryDocumentSnapshot<DocumentData>[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

  for (let page = 0; page < FIRESTORE_MAX_PAGINATION_PAGES; page++) {
    const q: Query<DocumentData> = lastDoc
      ? query(colRef, orderBy(documentId()), startAfter(lastDoc), limit(pageSize))
      : query(colRef, orderBy(documentId()), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    allDocs.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return allDocs;
}

/**
 * Consulta incremental por `updatedAt > sinceIso` para economizar leituras e banda no mobile.
 * Retorna `null` se não houver cursor válido, se o delta atingir o limite (exigindo paginação completa)
 * ou se a consulta falhar — permitindo fallback transparente para `fetchAllSubcollectionDocs`.
 */
export async function fetchIncrementalSubcollectionDocs(
  colRef: CollectionReference<DocumentData>,
  sinceIso: string | null | undefined,
  maxLimit: number = 250
): Promise<QueryDocumentSnapshot<DocumentData>[] | null> {
  if (!sinceIso || typeof sinceIso !== 'string' || !sinceIso.trim()) {
    return null;
  }
  try {
    const q: Query<DocumentData> = query(
      colRef,
      where('updatedAt', '>', sinceIso),
      orderBy('updatedAt', 'desc'),
      limit(maxLimit)
    );
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.docs.length >= maxLimit) {
      return null;
    }
    return snap.docs;
  } catch (err) {
    if (isOfflineError(err)) {
      throw err;
    }
    logger.warn('Consulta incremental por updatedAt indisponível; usando sincronização completa:', err);
    return null;
  }
}

export type BatchWriteOp =
  | {
      type: 'set';
      ref: DocumentReference<DocumentData>;
      data: Record<string, unknown>;
      merge?: boolean;
      label?: string;
    }
  | {
      type: 'delete';
      ref: DocumentReference<DocumentData>;
      label?: string;
    };

export interface BatchCommitResult {
  succeeded: number;
  failed: number;
  offline: boolean;
}

/**
 * Executa múltiplas operações de escrita/exclusão no Firestore usando `writeBatch` em lotes de até 400 ops,
 * reduzindo drasticamente round-trips em conexões móveis e caindo para escrita individual se algum lote falhar.
 */
export async function commitBatchWritesWithDb(
  db: Firestore,
  ops: BatchWriteOp[]
): Promise<BatchCommitResult> {
  if (!ops.length) {
    return { succeeded: 0, failed: 0, offline: false };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { succeeded: 0, failed: ops.length, offline: true };
  }

  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_CHUNK_SIZE) {
    const chunk = ops.slice(i, i + FIRESTORE_BATCH_CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.type === 'set') {
          if (op.merge) {
            batch.set(op.ref, op.data, { merge: true });
          } else {
            batch.set(op.ref, op.data);
          }
        } else {
          batch.delete(op.ref);
        }
      }
      await batch.commit();
      succeeded += chunk.length;
    } catch (err) {
      if (isOfflineError(err)) {
        return { succeeded, failed: ops.length - succeeded, offline: true };
      }
      logger.warn('Lote writeBatch falhou; executando fallback individual para preservar demais itens:', err);
      for (const op of chunk) {
        try {
          if (op.type === 'set') {
            if (op.merge) {
              await setDoc(op.ref, op.data, { merge: true });
            } else {
              await setDoc(op.ref, op.data);
            }
          } else {
            await deleteDoc(op.ref);
          }
          succeeded++;
        } catch (itemErr) {
          if (isOfflineError(itemErr)) {
            return { succeeded, failed: ops.length - succeeded, offline: true };
          }
          failed++;
          logger.warn(`Falha individual ao sincronizar ${op.label || op.ref.path}:`, itemErr);
        }
      }
    }
  }

  return { succeeded, failed, offline: false };
}
