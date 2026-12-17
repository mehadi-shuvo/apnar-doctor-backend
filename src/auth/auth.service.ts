/* eslint-disable @typescript-eslint/no-unused-vars */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from 'crypto';
import bcrypt from 'bcrypt';
import {
  Account,
  AccountRole,
  AccountStatus,
  OtpPurpose,
  Platform,
  Prisma,
  SocialProvider,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  FirebaseAuthService,
  FirebaseDecodedIdToken,
} from '../common/services/firebase-auth.service';
import { SignupDto } from './dto/email-signup.dto';
import { SendOtpDto } from './dto/send-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { SocialLoginDto } from './dto/social-login.dto';
import { SocialSignupDto } from './dto/social-signup.dto';
import { patientPasswordResetDTO } from './dto/patient-password-reset';
import { LoginDto } from './dto/login.dto';
import { JwtTokenService } from './jwt-token.service';
import { AuthRequestContext } from './types/request-context.type';
import { AuthRequestUser } from './types/auth-request-user.type';

type PatientAccount = Pick<
  Account,
  | 'id'
  | 'email'
  | 'mobileNumber'
  | 'role'
  | 'status'
  | 'preferredLang'
  | 'isMobileVerified'
  | 'isEmailVerified'
  | 'lastLoginAt'
  | 'createdAt'
  | 'updatedAt'
>;

type AccountWithProfiles = Account & {
  patient?: { id: string; profile?: unknown } | null;
  doctor?: { id: string } | null;
  admin?: { id: string; role?: string } | null;
  diagnosticStaff?: { id: string } | null;
};

const DUMMY_PASSWORD_HASH_FOR_TIMING_SAFE_LOGIN =
  '$2b$12$QdyUMJHl75Uie6nWKF0xY.KPxaWKKlcMP/GkyVX4ZeC.FoLmI/C1G';

@Injectable()
export class AuthService {
  constructor(
    private PrismaClient: PrismaService,
    private readonly firebaseAuthService: FirebaseAuthService,
    private readonly configService: ConfigService,
    private readonly jwtTokenService: JwtTokenService,
  ) {}

  /*============================================================
      User will sign up by email, phone number  and password
    ==========================================================*/
  async signup(payload: SignupDto) {
    const email = payload?.email?.trim().toLowerCase();
    let mobileNumber = payload?.mobileNumber?.trim();

    if (payload.role !== 'PATIENT' && payload.role !== 'DOCTOR') {
      throw new BadRequestException(
        'Signup is only supported for patient and doctor accounts',
      );
    }

    if (!email && !mobileNumber) {
      throw new BadRequestException('Email or mobile number is required');
    }

    if (mobileNumber) {
      mobileNumber = this.normalizeBdPhone(mobileNumber);

      const bdPhoneRegex = /^\+8801[3-9]\d{8}$/;

      if (!bdPhoneRegex.test(mobileNumber)) {
        throw new BadRequestException('Invalid Bangladesh mobile number');
      }
    }

    const passwordHash = await this.hashPassword(payload.password);

    try {
      const account = await this.PrismaClient.account.create({
        data: {
          email,
          mobileNumber,
          passwordHash,
          status: 'ACTIVE',
          role: payload.role,

          ...(payload.role === 'PATIENT' && {
            patient: {
              create: {},
            },
          }),

          ...(payload.role === 'DOCTOR' && {
            doctor: {
              create: {
                fullNameEn: '', // TODO: get from payload
                languagesSpoken: [],
              },
            },
          }),
        },
        include: {
          patient: true,
          doctor: true,
        },
      });

      const { passwordHash: _passwordHash, ...safeAccount } = account;

      return safeAccount;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          if (this.isPrismaUniqueTarget(error, 'email')) {
            throw new ConflictException('Email is already registered');
          }

          if (this.isPrismaUniqueTarget(error, 'mobileNumber')) {
            throw new ConflictException('Mobile number is already registered');
          }

          throw new ConflictException('Account already exists');
        }
      }

      throw new InternalServerErrorException('Failed to create account');
    }
  }

  async login(payload: LoginDto, context: AuthRequestContext = {}) {
    const identifier = this.normalizeLoginIdentifier(payload.identifier);

    const account = await this.PrismaClient.account.findFirst({
      where: identifier.email
        ? { email: identifier.email }
        : { mobileNumber: identifier.mobileNumber },
      include: {
        patient: {
          select: { id: true },
        },
        doctor: {
          select: { id: true },
        },
        admin: {
          select: { id: true },
        },
        diagnosticStaff: {
          select: { id: true },
        },
      },
    });

    const passwordHash =
      account?.passwordHash ?? DUMMY_PASSWORD_HASH_FOR_TIMING_SAFE_LOGIN;

    const isPasswordValid = await this.verifyPassword(
      payload.password,
      passwordHash,
    );

    if (!account || !account.passwordHash || !isPasswordValid) {
      throw new UnauthorizedException('Invalid identifier or password');
    }

    this.assertAccountCanAuthenticate(account);
    this.assertPlatformAllowed(account.role, payload.platform);

    const lastLoginAt = new Date();

    await this.PrismaClient.account.update({
      where: {
        id: account.id,
      },
      data: {
        lastLoginAt,
      },
    });

    const accountForResponse = {
      ...account,
      lastLoginAt,
    };

    return this.buildLoginResponse(accountForResponse, {
      platform: payload.platform,
      deviceId: payload.deviceId,
      ...context,
    });
  }

  async refresh(
    refreshToken: string | undefined,
    context: AuthRequestContext = {},
  ) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const refreshTokenHash = this.hashRefreshToken(refreshToken);
    const session = await this.PrismaClient.session.findFirst({
      where: {
        refreshTokenHash,
        revokedAt: null,
      },
      include: {
        account: {
          include: {
            patient: {
              select: { id: true },
            },
            doctor: {
              select: { id: true },
            },
            admin: {
              select: { id: true, role: true },
            },
            diagnosticStaff: {
              select: { id: true },
            },
          },
        },
      },
    });

    if (!session || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    this.assertAccountCanAuthenticate(session.account);

    const oldRefreshTokenHash = session.refreshTokenHash;
    const newRefreshToken = this.generateSecureToken();
    const refreshTokenExpiresAt = this.getRefreshTokenExpiresAt();
    const newRefreshTokenHash = this.hashRefreshToken(newRefreshToken);

    const rotationResult = await this.PrismaClient.session.updateMany({
      where: {
        id: session.id,
        refreshTokenHash: oldRefreshTokenHash,
      },
      data: {
        refreshTokenHash: newRefreshTokenHash,
        expiresAt: refreshTokenExpiresAt,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    if (rotationResult.count !== 1) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const accessToken = this.jwtTokenService.signAccessToken(
      session.account,
      session.id,
    );

    return {
      tokens: {
        tokenType: 'Bearer',
        accessToken: accessToken.accessToken,
        expiresInSeconds: accessToken.expiresInSeconds,
        refreshToken: newRefreshToken,
        refreshTokenExpiresAt,
        sessionId: session.id,
      },
    };
  }

  async logout(user: AuthRequestUser) {
    await this.PrismaClient.session.updateMany({
      where: {
        id: user.sessionId,
        accountId: user.accountId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return null;
  }

  async logoutAll(user: AuthRequestUser) {
    const result = await this.PrismaClient.session.updateMany({
      where: {
        accountId: user.accountId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return {
      revokedSessions: result.count,
    };
  }

  async me(user: AuthRequestUser) {
    const account = await this.PrismaClient.account.findUnique({
      where: {
        id: user.accountId,
      },
      include: {
        patient: {
          select: {
            id: true,
            profile: true,
          },
        },
        doctor: {
          select: {
            id: true,
            fullNameEn: true,
            fullNameBn: true,
            availabilityStatus: true,
            photoUrl: true,
            registrationNo: true,
          },
        },
        admin: {
          select: {
            id: true,
            fullNameEn: true,
            fullNameBn: true,
            role: true,
          },
        },
        diagnosticStaff: {
          select: {
            id: true,
            fullNameEn: true,
            fullNameBn: true,
            role: true,
            isReviewer: true,
            providerId: true,
          },
        },
      },
    });

    if (!account) {
      throw new UnauthorizedException('Account not found');
    }

    this.assertAccountCanAuthenticate(account);

    return this.toAccountResponse(account);
  }

  /* =========================================================
      SEND OTP
  ========================================================== */

  async sendOtp(payload: SendOtpDto) {
    const { purpose, accountId } = payload;

    const target = this.normalizeTarget(payload.target);
    const account = await this.resolveOtpAccount(accountId, target, purpose);

    // Preserve a non-enumerating public response for an unknown account.
    if (!account && purpose !== OtpPurpose.REGISTRATION) {
      return this.otpAcceptedResponse(target);
    }

    // Check existing active OTP
    const existingOtp = await this.PrismaClient.otp.findFirst({
      where: {
        target,
        purpose,
        accountId: account?.id ?? null,
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    // Cooldown
    if (existingOtp && existingOtp.resendAfter > new Date()) {
      const remainingSeconds = Math.ceil(
        (existingOtp.resendAfter.getTime() - Date.now()) / 1000,
      );

      throw new BadRequestException(
        `Please wait ${remainingSeconds} seconds before requesting another OTP`,
      );
    }

    // Remove old OTPs
    await this.PrismaClient.otp.deleteMany({
      where: {
        target,
        purpose,
        accountId: account?.id ?? null,
      },
    });

    // Generate OTP
    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');

    // Hash OTP
    const codeHash = this.hashOtp(otp, target, purpose, account?.id ?? null);

    const now = Date.now();

    // Save OTP
    await this.PrismaClient.otp.create({
      data: {
        target,
        purpose,
        accountId: account?.id ?? null,

        codeHash,
        hashAlgorithm: 'HMAC_SHA256_V1',

        expiresAt: new Date(now + 5 * 60 * 1000),

        resendAfter: new Date(now + 60 * 1000),
      },
    });

    // Delivery is intentionally not simulated through logs or API responses.
    // A provider-backed delivery implementation is required before OTP flows
    // can be enabled for production use.

    return this.otpAcceptedResponse(target);
  }

  private otpAcceptedResponse(target: string) {
    return {
      success: true,
      message: 'OTP sent successfully',

      data: {
        target: this.maskTarget(target),

        expiresInSeconds: 300,
        resendAfterSeconds: 60,
      },
    };
  }

  /* =========================================================
      VERIFY OTP
  ========================================================== */

  async verifyOtp(payload: VerifyOtpDto) {
    const { purpose, code } = payload;

    const target = this.normalizeTarget(payload.target);
    const account = await this.resolveOtpAccount(
      payload.accountId,
      target,
      purpose,
    );

    if (!account && purpose !== OtpPurpose.REGISTRATION) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    const otpRecord = await this.PrismaClient.otp.findFirst({
      where: {
        target,
        purpose,
        accountId: account?.id ?? null,
        usedAt: null,
        hashAlgorithm: 'HMAC_SHA256_V1',
      },

      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!otpRecord) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    // Expired
    if (otpRecord.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    // Max attempts
    if (otpRecord.attempts >= otpRecord.maxAttempts) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    // Hash incoming OTP
    const codeHash = this.hashOtp(code, target, purpose, account?.id ?? null);

    // Invalid OTP
    if (otpRecord.codeHash !== codeHash) {
      const incremented = await this.PrismaClient.otp.updateMany({
        where: {
          id: otpRecord.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: otpRecord.maxAttempts },
          hashAlgorithm: 'HMAC_SHA256_V1',
        },
        data: { attempts: { increment: 1 } },
      });

      if (incremented.count !== 1) {
        throw new BadRequestException('Invalid or expired verification code');
      }

      throw new BadRequestException('Invalid or expired verification code');
    }

    const grantToken = randomBytes(32).toString('base64url');
    const result = await this.PrismaClient.$transaction(async (tx) => {
      const consumed = await tx.otp.updateMany({
        where: {
          id: otpRecord.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: otpRecord.maxAttempts },
          hashAlgorithm: 'HMAC_SHA256_V1',
        },
        data: { usedAt: new Date() },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException('Invalid or expired verification code');
      }

      await tx.otpVerificationGrant.create({
        data: {
          otpId: otpRecord.id,
          accountId: account?.id ?? null,
          target,
          purpose,
          tokenHash: this.hashGrant(
            grantToken,
            target,
            purpose,
            account?.id ?? null,
          ),
          expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        },
      });

      // Update verification status
      // Mobile verification
      if (account && this.isPhone(target)) {
        await tx.account.update({
          where: {
            id: account.id,
          },

          data: {
            isMobileVerified: true,
          },
        });
      }

      // Email verification
      if (account && this.isEmail(target)) {
        await tx.account.update({
          where: {
            id: account.id,
          },

          data: {
            isEmailVerified: true,
          },
        });
      }
      return { verificationGrant: grantToken };
    });

    return {
      success: true,
      message: 'OTP verified successfully',

      data: {
        target: this.maskTarget(target),
        ...result,
      },
    };
  }

  /* =========================================================
      reset patient password
  ========================================================== */

  patientPasswordReset(_payload: patientPasswordResetDTO): Promise<never> {
    // This public route previously trusted client-supplied account identity.
    // Keep the contract path reserved, but make it unavailable until an OTP
    // challenge can be atomically consumed and all account sessions revoked.
    return Promise.reject(
      new ServiceUnavailableException(
        'Password reset is temporarily unavailable. Please contact support.',
      ),
    );
  }

  /* =========================================================
      GOOGLE / FACEBOOK LOGIN WITH FIREBASE
  ========================================================== */

  async socialLogin(payload: SocialLoginDto) {
    return this.authenticatePatientWithSocialProvider(
      payload.provider,
      payload.idToken,
    );
  }

  async googleSignup(payload: SocialSignupDto) {
    return this.authenticatePatientWithSocialProvider(
      SocialProvider.GOOGLE,
      payload.idToken,
    );
  }

  async facebookSignup(payload: SocialSignupDto) {
    return this.authenticatePatientWithSocialProvider(
      SocialProvider.FACEBOOK,
      payload.idToken,
    );
  }

  private async authenticatePatientWithSocialProvider(
    provider: SocialProvider,
    idToken: string,
  ) {
    const firebaseUser = await this.firebaseAuthService.verifyIdToken(idToken);

    this.assertFirebaseProvider(provider, firebaseUser);

    const providerUid = firebaseUser.uid;
    const email = firebaseUser.email?.trim().toLowerCase() || null;
    const emailVerified = Boolean(firebaseUser.email_verified);
    const now = new Date();

    const linkedLogin = await this.PrismaClient.socialLogin.findUnique({
      where: {
        provider_providerUid: {
          provider,
          providerUid,
        },
      },
      include: {
        account: {
          include: {
            patient: true,
          },
        },
      },
    });

    if (linkedLogin) {
      this.assertPatientCanLogin(linkedLogin.account);

      const account = await this.PrismaClient.account.update({
        where: {
          id: linkedLogin.accountId,
        },
        data: {
          lastLoginAt: now,
          ...(emailVerified ? { isEmailVerified: true } : {}),
          ...(linkedLogin.account.status === 'PENDING_VERIFICATION'
            ? { status: 'ACTIVE' }
            : {}),
        },
        include: {
          patient: true,
        },
      });

      return this.buildLoginResponse(account, { isNewAccount: false });
    }

    try {
      const loginResult = await this.PrismaClient.$transaction(async (tx) => {
        const existingAccount = email
          ? await tx.account.findUnique({
              where: {
                email,
              },
              include: {
                patient: true,
              },
            })
          : null;

        if (existingAccount) {
          this.assertPatientCanLogin(existingAccount);

          await tx.socialLogin.create({
            data: {
              accountId: existingAccount.id,
              provider,
              providerUid,
              email,
            },
          });

          const patient =
            existingAccount.patient ||
            (await tx.patient.create({
              data: {
                accountId: existingAccount.id,
              },
            }));

          const updatedAccount = await tx.account.update({
            where: {
              id: existingAccount.id,
            },
            data: {
              lastLoginAt: now,
              ...(emailVerified ? { isEmailVerified: true } : {}),
              ...(existingAccount.status === 'PENDING_VERIFICATION'
                ? { status: 'ACTIVE' }
                : {}),
            },
          });

          return {
            account: {
              ...updatedAccount,
              patient,
            },
            isNewAccount: false,
          };
        }

        const account = await tx.account.create({
          data: {
            email,
            role: 'PATIENT',
            status: 'ACTIVE',
            fcmTokens: [],
            isEmailVerified: emailVerified,
            lastLoginAt: now,
            patient: {
              create: {},
            },
            socialLogins: {
              create: {
                provider,
                providerUid,
                email,
              },
            },
          },
          include: {
            patient: true,
          },
        });

        return {
          account,
          isNewAccount: true,
        };
      });

      return this.buildLoginResponse(loginResult.account, {
        isNewAccount: loginResult.isNewAccount,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'This social login is already linked to another account',
          );
        }
      }

      throw error;
    }
  }

  /* =========================================================
      HELPERS
  ========================================================== */

  private normalizeTarget(target: string): string {
    target = target.trim();

    // Email
    if (target.includes('@')) {
      return target.toLowerCase();
    }

    // Bangladesh phone normalize
    if (target.startsWith('+880')) {
      return target;
    }

    if (target.startsWith('880')) {
      return `+${target}`;
    }

    if (target.startsWith('01')) {
      return `+88${target}`;
    }

    return target;
  }

  async consumeOtpVerificationGrant(
    tx: Prisma.TransactionClient,
    input: {
      verificationGrant: string;
      target: string;
      purpose: OtpPurpose;
      accountId?: string;
    },
  ): Promise<boolean> {
    const target = this.normalizeTarget(input.target);
    const requiresAccount =
      input.purpose === OtpPurpose.PASSWORD_RESET ||
      input.purpose === OtpPurpose.LOGIN;

    if (requiresAccount && !input.accountId) {
      return false;
    }

    const consumed = await tx.otpVerificationGrant.updateMany({
      where: {
        tokenHash: this.hashGrant(
          input.verificationGrant,
          target,
          input.purpose,
          input.accountId ?? null,
        ),
        target,
        purpose: input.purpose,
        accountId: input.accountId ?? null,
        expiresAt: { gt: new Date() },
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });

    return consumed.count === 1;
  }

  private async resolveOtpAccount(
    accountId: string | undefined,
    target: string,
    purpose: OtpPurpose,
  ): Promise<PatientAccount | null> {
    if (!this.isPhone(target) && !this.isEmail(target)) {
      throw new BadRequestException('Invalid email or mobile number');
    }

    const account = await this.PrismaClient.account.findFirst({
      where: {
        role: 'PATIENT',
        ...(accountId
          ? { id: accountId }
          : this.isEmail(target)
            ? { email: target }
            : { mobileNumber: target }),
      },
      select: {
        id: true,
        email: true,
        mobileNumber: true,
        role: true,
        status: true,
        preferredLang: true,
        isMobileVerified: true,
        isEmailVerified: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!account) return null;

    if (this.isEmail(target) && account.email !== target) {
      return null;
    }

    if (this.isPhone(target) && account.mobileNumber !== target) {
      return null;
    }

    if (
      (purpose === OtpPurpose.PASSWORD_RESET || purpose === OtpPurpose.LOGIN) &&
      !account.id
    ) {
      return null;
    }

    return account;
  }

  private hashOtp(
    code: string,
    target: string,
    purpose: OtpPurpose,
    accountId: string | null,
  ): string {
    return this.hashOtpMaterial('otp:v1', code, target, purpose, accountId);
  }

  private hashGrant(
    token: string,
    target: string,
    purpose: OtpPurpose,
    accountId: string | null,
  ): string {
    return this.hashOtpMaterial(
      'otp-grant:v1',
      token,
      target,
      purpose,
      accountId,
    );
  }

  private hashOtpMaterial(
    domain: string,
    value: string,
    target: string,
    purpose: OtpPurpose,
    accountId: string | null,
  ): string {
    const secret = this.configService.get<string>('OTP_HMAC_SECRET');

    if (!secret) {
      throw new InternalServerErrorException(
        'OTP security configuration is unavailable',
      );
    }

    return createHmac('sha256', secret)
      .update(
        `${domain}\u0000${purpose}\u0000${accountId ?? ''}\u0000${target}\u0000${value}`,
      )
      .digest('base64url');
  }

  private isPhone(target: string): boolean {
    const bdPhoneRegex = /^\+8801[3-9]\d{8}$/;

    return bdPhoneRegex.test(target);
  }

  private isEmail(target: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target);
  }

  private maskTarget(target: string): string {
    // Phone
    if (this.isPhone(target)) {
      return `${target.slice(0, 6)}******${target.slice(-2)}`;
    }

    // Email
    if (this.isEmail(target)) {
      const [name, domain] = target.split('@');

      return `${name.slice(0, 2)}****@${domain}`;
    }

    return target;
  }

  private async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  private async verifyPassword(
    password: string,
    passwordHash: string,
  ): Promise<boolean> {
    if (passwordHash.startsWith('$2a$') || passwordHash.startsWith('$2b$')) {
      return bcrypt.compare(password, passwordHash);
    }

    const [algorithm, salt, storedDerivedKey] = passwordHash.split(':');

    if (algorithm !== 'scrypt' || !salt || !storedDerivedKey) {
      return false;
    }

    const derivedKey = scryptSync(password, salt, 64);
    const storedBuffer = Buffer.from(storedDerivedKey, 'hex');

    if (derivedKey.length !== storedBuffer.length) {
      return false;
    }

    return timingSafeEqual(derivedKey, storedBuffer);
  }

  private normalizeLoginIdentifier(identifier: string): {
    email?: string;
    mobileNumber?: string;
  } {
    const normalized = this.normalizeTarget(identifier);

    if (this.isEmail(normalized)) {
      return {
        email: normalized,
      };
    }

    if (this.isPhone(normalized)) {
      return {
        mobileNumber: normalized,
      };
    }

    throw new BadRequestException('Invalid email or mobile number');
  }

  private assertPlatformAllowed(role: AccountRole, platform: Platform): void {
    if (platform === Platform.MOBILE && role !== AccountRole.PATIENT) {
      throw new ForbiddenException('Mobile login is only allowed for patients');
    }

    if (platform === Platform.WEB && role === AccountRole.PATIENT) {
      throw new ForbiddenException('Patient accounts must use mobile login');
    }
  }

  private assertAccountCanAuthenticate(
    account: Pick<Account, 'deletedAt' | 'status'>,
  ): void {
    if (account.deletedAt || account.status === AccountStatus.DELETED) {
      throw new UnauthorizedException('This account has been deleted');
    }

    if (account.status !== AccountStatus.ACTIVE) {
      throw new UnauthorizedException('This account is not active');
    }
  }

  private isPrismaUniqueTarget(
    error: Prisma.PrismaClientKnownRequestError,
    field: string,
  ): boolean {
    const target = error.meta?.target;

    return Array.isArray(target) && target.includes(field);
  }

  private toPatientAccountResponse(account: PatientAccount) {
    return {
      id: account.id,
      email: account.email,
      mobileNumber: account.mobileNumber,
      role: account.role,
      status: account.status,
      preferredLang: account.preferredLang,
      isMobileVerified: account.isMobileVerified,
      isEmailVerified: account.isEmailVerified,
      lastLoginAt: account.lastLoginAt,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    };
  }

  private toAccountResponse(account: AccountWithProfiles) {
    return {
      ...this.toPatientAccountResponse(account),
      patient:
        account.patient && 'profile' in account.patient
          ? account.patient
          : account.patient
            ? { id: account.patient.id }
            : null,
      doctor: account.doctor ?? null,
      admin: account.admin ?? null,
      diagnosticStaff: account.diagnosticStaff ?? null,
    };
  }

  private normalizeBdPhone(phone: string): string {
    if (phone.startsWith('+880')) {
      return phone;
    }

    if (phone.startsWith('880')) {
      return `+${phone}`;
    }

    if (phone.startsWith('01')) {
      return `+88${phone}`;
    }

    return phone;
  }

  private assertFirebaseProvider(
    provider: SocialProvider,
    firebaseUser: FirebaseDecodedIdToken,
  ) {
    const firebaseProvider = firebaseUser.firebase?.sign_in_provider;
    const allowedProvider =
      provider === SocialProvider.GOOGLE ? 'google.com' : 'facebook.com';

    if (firebaseProvider !== allowedProvider) {
      throw new UnauthorizedException(
        `Firebase token is not a ${provider.toLowerCase()} login token`,
      );
    }
  }

  private assertPatientCanLogin(
    account: Account & { patient?: unknown },
  ): void {
    if (account.role !== 'PATIENT') {
      throw new ConflictException('This social account is not a patient');
    }

    if (account.deletedAt || account.status === 'DELETED') {
      throw new UnauthorizedException('Patient account has been deleted');
    }

    if (account.status === 'SUSPENDED') {
      throw new UnauthorizedException('Patient account is suspended');
    }
  }

  private async buildLoginResponse(
    account: AccountWithProfiles,
    options?: {
      isNewAccount?: boolean;
      platform?: Platform;
      deviceId?: string;
      userAgent?: string;
      ipAddress?: string;
    },
  ) {
    const refreshToken = this.generateSecureToken();
    const refreshTokenExpiresAt = this.getRefreshTokenExpiresAt();

    const session = await this.PrismaClient.session.create({
      data: {
        accountId: account.id,
        refreshTokenHash: this.hashRefreshToken(refreshToken),
        platform:
          options?.platform ??
          (account.role === AccountRole.PATIENT
            ? Platform.MOBILE
            : Platform.WEB),
        deviceId: options?.deviceId,
        userAgent: options?.userAgent,
        ipAddress: options?.ipAddress,
        expiresAt: refreshTokenExpiresAt,
      },
    });
    const accessToken = this.jwtTokenService.signAccessToken(
      account,
      session.id,
    );

    return {
      account: {
        ...this.toPatientAccountResponse(account),
        patientId: account.patient?.id ?? null,
        doctorId: account.doctor?.id ?? null,
        adminId: account.admin?.id ?? null,
        diagnosticStaffId: account.diagnosticStaff?.id ?? null,
      },
      ...(typeof options?.isNewAccount === 'boolean'
        ? { isNewAccount: options.isNewAccount }
        : {}),
      tokens: {
        tokenType: 'Bearer',
        accessToken: accessToken.accessToken,
        expiresInSeconds: accessToken.expiresInSeconds,
        refreshToken,
        refreshTokenExpiresAt,
        sessionId: session.id,
      },
    };
  }

  private generateSecureToken(): string {
    return randomBytes(48).toString('base64url');
  }

  private hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

  private getRefreshTokenExpiresAt(): Date {
    const days = this.getNumberConfig(
      'JWT_REFRESH_EXPIRES_IN_DAYS',
      this.getNumberConfig('REFRESH_TOKEN_EXPIRES_IN_DAYS', 30),
    );

    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  private getNumberConfig(key: string, fallback: number): number {
    const value = this.configService.get<string | number>(key);
    const parsed =
      typeof value === 'number' ? value : value ? Number(value) : fallback;

    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}
