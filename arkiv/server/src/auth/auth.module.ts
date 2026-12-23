import { Module } from '@nestjs/common';
import { AdminInitService } from './admin-init.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, AdminInitService],
})
export class AuthModule {}
