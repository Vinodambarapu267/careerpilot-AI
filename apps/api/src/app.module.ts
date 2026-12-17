import { resolve } from "node:path";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { APP_GUARD } from "@nestjs/core";
import { AccountController } from "./account/account.controller";
import { AIGatewayService } from "./ai/ai-gateway.service";
import { ApplicationsController } from "./applications/applications.controller";
import { ApplicationsService } from "./applications/applications.service";
import { AuthController } from "./auth/auth.controller";
import { AuthService } from "./auth/auth.service";
import { AuditService } from "./common/audit.service";
import { RedisCacheService } from "./common/cache.service";
import { QueueService } from "./common/queue.service";
import { PrivateStorageService } from "./common/storage.service";
import { DocumentsController } from "./documents/documents.controller";
import { DocumentsService } from "./documents/documents.service";
import { JobsController } from "./jobs/jobs.controller";
import { JobsService } from "./jobs/jobs.service";
import { MatchingController } from "./matching/matching.controller";
import { MatchingService } from "./matching/matching.service";
import { ProfilesController } from "./profiles/profiles.controller";
import { ProfilesService } from "./profiles/profiles.service";
import { ResumesController } from "./resumes/resumes.controller";
import { ResumesService } from "./resumes/resumes.service";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [resolve(process.cwd(), "../../.env"), resolve(process.cwd(), ".env")],
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 2000 }]),
  ],
  controllers: [
    AuthController,
    ProfilesController,
    DocumentsController,
    JobsController,
    MatchingController,
    ResumesController,
    ApplicationsController,
    AccountController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    AuditService,
    RedisCacheService,
    PrivateStorageService,
    QueueService,
    AIGatewayService,
    AuthService,
    ProfilesService,
    DocumentsService,
    JobsService,
    MatchingService,
    ResumesService,
    ApplicationsService,
  ],
})
export class AppModule {}
