import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { successResponse } from '../common/utils/api-response.util';
import { SendOtpDto } from './dto/send-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { SocialLoginDto } from './dto/social-login.dto';
import { SocialSignupDto } from './dto/social-signup.dto';
import { patientPasswordResetDTO } from './dto/patient-password-reset';
import { Throttle } from '@nestjs/throttler';
import { SignupDto } from './dto/email-signup.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { AuthenticatedRequest } from './types/authenticated-request.type';
import type { Request, Response } from 'express';

@Controller({
  path: 'auth',
  version: '1',
})
@ApiTags('Auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signup')
  @ApiOperation({ summary: 'Create an account with email or mobile number' })
  @ApiResponse({ status: 201, description: 'Account created successfully.' })
  @ApiResponse({ status: 400, description: 'Invalid signup payload.' })
  async mobileOrEmailSignup(@Body() payload: SignupDto) {
    const result: unknown = await this.authService.signup(payload);

    return successResponse(
      HttpStatus.CREATED,
      'Account created Successfully',
      result,
    );
  }

  @Post('login')
  @ApiOperation({ summary: 'Login with email or mobile number' })
  @ApiResponse({ status: 200, description: 'Login successful.' })
  @ApiResponse({ status: 401, description: 'Invalid credentials.' })
  async mobileOrEmailLogin(
    @Body() payload: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(
      payload,
      this.getRequestContext(request),
    );
    this.setAuthCookies(response, result.tokens);

    return successResponse(HttpStatus.OK, 'Login successful', result);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access and refresh tokens' })
  @ApiResponse({ status: 200, description: 'Token refreshed successfully.' })
  @ApiResponse({ status: 401, description: 'Refresh token is invalid.' })
  async refresh(
    @Body() payload: RefreshTokenDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken =
      payload.refreshToken ?? this.getCookieValue(request, 'refreshToken');
    const result = await this.authService.refresh(
      refreshToken,
      this.getRequestContext(request),
    );

    this.setAuthCookies(response, result.tokens);

    return successResponse(
      HttpStatus.OK,
      'Token refreshed successfully',
      result,
    );
  }

  @Post('logout')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout the current authenticated session' })
  @ApiResponse({ status: 200, description: 'Logout successful.' })
  @ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
  @UseGuards(JwtAuthGuard)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.logout(request.user);
    this.clearAuthCookies(response);

    return successResponse(HttpStatus.OK, 'Logout successful', result);
  }

  @Post('logout-all')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout all sessions for the current account' })
  @ApiResponse({ status: 200, description: 'Logged out from all sessions.' })
  @ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
  @UseGuards(JwtAuthGuard)
  async logoutAll(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.logoutAll(request.user);
    this.clearAuthCookies(response);

    return successResponse(
      HttpStatus.OK,
      'Logged out from all sessions',
      result,
    );
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the current authenticated account profile' })
  @ApiResponse({ status: 200, description: 'Account profile fetched.' })
  @ApiResponse({ status: 401, description: 'JWT bearer token is required.' })
  @UseGuards(JwtAuthGuard)
  async me(@Req() request: AuthenticatedRequest) {
    const result = await this.authService.me(request.user);

    return successResponse(HttpStatus.OK, 'Account profile fetched', result);
  }

  @Post('send-otp')
  @ApiOperation({ summary: 'Send an OTP to an email or mobile target' })
  @ApiResponse({ status: 201, description: 'OTP sent successfully.' })
  @ApiResponse({ status: 429, description: 'OTP request rate limit exceeded.' })
  @Throttle({
    short: { limit: 2, ttl: 10000 }, // Max 2 requests per 10s (prevents double clicking)
    medium: { limit: 5, ttl: 300000 }, // Max 5 requests per 5 minutes (prevents billing abuse)
  })
  async sendOtp(@Body() sendOtpDto: SendOtpDto) {
    const result = await this.authService.sendOtp(sendOtpDto);

    return successResponse(HttpStatus.CREATED, 'OTP sent successfully', result);
  }

  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify an OTP code' })
  @ApiResponse({ status: 200, description: 'OTP verified successfully.' })
  @ApiResponse({ status: 400, description: 'Invalid or expired OTP.' })
  @Throttle({
    short: { limit: 3, ttl: 10000 }, // Max 3 rapid attempts
    medium: { limit: 10, ttl: 60000 }, // Max 10 attempts per minute (prevents automated guessing)
  })
  async verifyOtp(@Body() verifyOtpDto: VerifyOtpDto) {
    const result = await this.authService.verifyOtp(verifyOtpDto);

    return successResponse(HttpStatus.OK, 'OTP verified successfully', result);
  }

  @Patch('patient/reset-password')
  @ApiOperation({ summary: 'Reset a patient account password' })
  @ApiResponse({ status: 200, description: 'Password changed successfully.' })
  @ApiResponse({
    status: 503,
    description:
      'Password reset is temporarily unavailable pending secure OTP verification.',
  })
  @ApiResponse({ status: 400, description: 'Invalid password reset payload.' })
  @Throttle({
    medium: { limit: 3, ttl: 900000 }, // Max 3 resets allowed per 15 minutes
  })
  async patientPasswordReset(
    @Body() patientPasswordResetDTO: patientPasswordResetDTO,
  ) {
    const result: unknown = await this.authService.patientPasswordReset(
      patientPasswordResetDTO,
    );

    return successResponse(
      HttpStatus.OK,
      'Password changed successfully',
      result,
    );
  }

  @Post('social-login')
  @ApiOperation({ summary: 'Login with a supported social provider' })
  @ApiResponse({ status: 200, description: 'Login successful.' })
  @ApiResponse({ status: 401, description: 'Social token is invalid.' })
  async socialLogin(@Body() socialLoginDto: SocialLoginDto) {
    const result = await this.authService.socialLogin(socialLoginDto);

    return successResponse(HttpStatus.OK, 'Login successful', result);
  }

  @Post('google-signup')
  @ApiOperation({ summary: 'Create an account with Google signup' })
  @ApiResponse({ status: 201, description: 'Google signup successful.' })
  @ApiResponse({ status: 400, description: 'Invalid Google signup payload.' })
  async googleSignup(@Body() socialSignupDto: SocialSignupDto) {
    const result = await this.authService.googleSignup(socialSignupDto);

    return successResponse(
      HttpStatus.CREATED,
      'Google signup successful',
      result,
    );
  }

  @Post('facebook-signup')
  @ApiOperation({ summary: 'Create an account with Facebook signup' })
  @ApiResponse({ status: 201, description: 'Facebook signup successful.' })
  @ApiResponse({ status: 400, description: 'Invalid Facebook signup payload.' })
  async facebookSignup(@Body() socialSignupDto: SocialSignupDto) {
    const result = await this.authService.facebookSignup(socialSignupDto);

    return successResponse(
      HttpStatus.CREATED,
      'Facebook signup successful',
      result,
    );
  }

  private setAuthCookies(
    response: Response,
    tokens: {
      accessToken: string;
      refreshToken: string;
      expiresInSeconds: number;
      refreshTokenExpiresAt: Date;
    },
  ) {
    const isProduction = process.env.NODE_ENV === 'production';
    const sameSite = isProduction ? 'none' : 'lax';

    response.cookie('accessToken', tokens.accessToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite,
      path: '/',
      maxAge: tokens.expiresInSeconds * 1000,
    });

    response.cookie('refreshToken', tokens.refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite,
      path: '/',
      expires: new Date(tokens.refreshTokenExpiresAt),
    });
  }

  private clearAuthCookies(response: Response) {
    const isProduction = process.env.NODE_ENV === 'production';
    const sameSite = isProduction ? 'none' : 'lax';
    const cookieOptions = {
      httpOnly: true,
      secure: isProduction,
      sameSite,
      path: '/',
    } as const;

    response.clearCookie('accessToken', cookieOptions);
    response.clearCookie('refreshToken', cookieOptions);
  }

  private getRequestContext(request: Request) {
    return {
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    };
  }

  private getCookieValue(request: Request, name: string): string | undefined {
    const cookieHeader = request.headers.cookie;

    if (!cookieHeader) {
      return undefined;
    }

    const cookies = cookieHeader.split(';').map((cookie) => cookie.trim());
    const cookie = cookies.find((item) => item.startsWith(`${name}=`));

    if (!cookie) {
      return undefined;
    }

    return decodeURIComponent(cookie.slice(name.length + 1));
  }
}
