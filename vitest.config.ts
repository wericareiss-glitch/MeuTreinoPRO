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
            'src/utils/logger.ts',
            'src/utils/homeRoutineRotation.ts',
            'src/utils/biometric/biometricCrypto.ts',
            'src/utils/biometric/localPinAuth.ts',
            'src/services/firebase/firebaseSanitizers.ts',
            'src/services/firebase/firestoreContract.ts',
          ],
          thresholds: {
            lines: 70,
            functions: 70,
            statements: 70,
          },
        },
      },
    })
  )
);
