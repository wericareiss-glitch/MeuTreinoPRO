import { mergeConfig, defineConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      test: {
        setupFiles: ['./src/test/vitestSetup.ts'],
        coverage: {
          provider: 'v8',
          reporter: ['text-summary', 'json-summary'],
          include: [
            'src/utils/prEngine.ts',
            'src/utils/volumeEngine.ts',
            'src/utils/plateCalculator.ts',
            'src/utils/backupCrypto.ts',
            'src/utils/backupGuards.ts',
            'src/utils/logger.ts',
            'src/utils/homeRoutineRotation.ts',
            'src/utils/homeAnalyticsEngine.ts',
            'src/utils/routineGenerator/focusZones.ts',
            'src/utils/syncConflict.ts',
            'src/utils/sessionRebuilder.ts',
            'src/utils/storage/legacyDecode.ts',
            'src/utils/storage/workoutMath.ts',
            'src/utils/progressiveOverload.ts',
            'src/utils/biometric/biometricCrypto.ts',
            'src/utils/biometric/localPinAuth.ts',
            'src/services/firebase/firebaseSanitizers.ts',
            'src/services/firebase/firestoreContract.ts',
            'src/services/firebase/cloudOpBuilders.ts',
            'src/services/sync/syncProfileMerge.ts',
            'src/services/sync/syncMergeUtils.ts',
          ],
          thresholds: {
            lines: 80,
            functions: 85,
            statements: 80,
            branches: 68,
          },
        },
      },
    })
  )
);
