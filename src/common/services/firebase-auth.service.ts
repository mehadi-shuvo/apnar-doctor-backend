import {
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRequire } from 'module';

type FirebaseApp = {
  name: string;
};

type FirebaseServiceAccount = {
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
};

export type FirebaseDecodedIdToken = {
  uid: string;
  email?: string;
  email_verified?: boolean;
  firebase?: {
    sign_in_provider?: string;
  };
};

type FirebaseAdmin = {
  apps: Array<FirebaseApp | null>;
  auth(app?: FirebaseApp): {
    verifyIdToken(
      idToken: string,
      checkRevoked?: boolean,
    ): Promise<FirebaseDecodedIdToken>;
  };
  credential: {
    cert(serviceAccount: FirebaseServiceAccount): unknown;
  };
  initializeApp(options?: {
    credential?: unknown;
    projectId?: string;
  }): FirebaseApp;
};

const requireFromServer = createRequire(__filename);

const loadFirebaseAdmin = (): FirebaseAdmin => {
  try {
    return requireFromServer('firebase-admin') as FirebaseAdmin;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';

    throw new InternalServerErrorException(
      `Firebase Admin SDK could not be loaded: ${message}`,
    );
  }
};

@Injectable()
export class FirebaseAuthService {
  private app?: FirebaseApp;
  private firebaseAdmin?: FirebaseAdmin;

  constructor(private readonly configService: ConfigService) {}

  async verifyIdToken(idToken: string): Promise<FirebaseDecodedIdToken> {
    const admin = this.getFirebaseAdmin();
    const auth = admin.auth(this.getApp());

    try {
      return await auth.verifyIdToken(idToken, true);
    } catch {
      throw new UnauthorizedException('Invalid or expired Firebase token');
    }
  }

  private getFirebaseAdmin(): FirebaseAdmin {
    if (!this.firebaseAdmin) {
      this.firebaseAdmin = loadFirebaseAdmin();
    }

    return this.firebaseAdmin;
  }

  private getApp(): FirebaseApp {
    if (this.app) {
      return this.app;
    }

    const admin = this.getFirebaseAdmin();
    const existingApp = admin.apps[0];
    if (existingApp) {
      this.app = existingApp;
      return this.app;
    }

    const serviceAccount = this.getServiceAccount();
    if (serviceAccount) {
      this.app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });

      return this.app;
    }

    const projectId = this.configService.get<string>('FIREBASE_PROJECT_ID');
    if (projectId) {
      this.app = admin.initializeApp({ projectId });
      return this.app;
    }

    throw new InternalServerErrorException(
      'Firebase credentials are not configured',
    );
  }

  private getServiceAccount(): FirebaseServiceAccount | null {
    const serviceAccountBase64 = this.configService.get<string>(
      'FIREBASE_SERVICE_ACCOUNT_BASE64',
    );

    if (serviceAccountBase64) {
      let parsed: Record<string, unknown>;

      try {
        parsed = JSON.parse(
          Buffer.from(serviceAccountBase64, 'base64').toString('utf8'),
        ) as Record<string, unknown>;
      } catch {
        throw new InternalServerErrorException(
          'Firebase service account credentials are invalid',
        );
      }

      return this.buildServiceAccount({
        projectId:
          this.stringValue(parsed.projectId) ||
          this.stringValue(parsed.project_id),
        clientEmail:
          this.stringValue(parsed.clientEmail) ||
          this.stringValue(parsed.client_email),
        privateKey:
          this.stringValue(parsed.privateKey) ||
          this.stringValue(parsed.private_key),
      });
    }

    const projectId = this.configService.get<string>('FIREBASE_PROJECT_ID');
    const clientEmail = this.configService.get<string>('FIREBASE_CLIENT_EMAIL');
    const privateKey = this.configService
      .get<string>('FIREBASE_PRIVATE_KEY')
      ?.replace(/\\n/g, '\n');

    if (!projectId || !clientEmail || !privateKey) {
      return null;
    }

    return this.buildServiceAccount({
      projectId,
      clientEmail,
      privateKey,
    });
  }

  private buildServiceAccount(
    serviceAccount: Partial<FirebaseServiceAccount>,
  ): FirebaseServiceAccount {
    if (
      !serviceAccount.projectId ||
      !serviceAccount.clientEmail ||
      !serviceAccount.privateKey
    ) {
      throw new InternalServerErrorException(
        'Firebase service account credentials are invalid',
      );
    }

    return {
      projectId: serviceAccount.projectId,
      clientEmail: serviceAccount.clientEmail,
      privateKey: serviceAccount.privateKey.replace(/\\n/g, '\n'),
    };
  }

  private stringValue(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value : undefined;
  }
}
