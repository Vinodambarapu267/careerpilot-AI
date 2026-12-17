import "reflect-metadata";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

for (const candidate of [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "../../.env"),
  resolve(__dirname, "../../../.env"),
]) {
  if (existsSync(candidate) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(candidate);
    break;
  }
}

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import compression from "compression";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { validateEnv } from "./common/env";
import { GlobalExceptionFilter } from "./common/global-exception.filter";
import { observabilityMiddleware } from "./common/observability";

async function bootstrap() {
  const env = validateEnv();
  const logger = new Logger("Bootstrap");

  const app = await NestFactory.create(AppModule, {
    logger: env.NODE_ENV === "production" ? ["error", "warn", "log"] : ["error", "warn", "log", "debug"],
  });

  app.use(helmet());
  app.use(compression({ threshold: 4096 }));
  app.use(observabilityMiddleware);
  app.enableShutdownHooks();
  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new GlobalExceptionFilter());

  const allowedOrigins = new Set(
    [
      env.WEB_URL,
      ...(env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(",").map((o) => o.trim()) : []),
    ].filter(Boolean)
  );

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin "${origin}" is not allowed by CORS policy.`));
      }
    },
    credentials: true,
    exposedHeaders: ["Content-Disposition"],
  });

  if (env.NODE_ENV !== "production" || env.ENABLE_SWAGGER) {
    const config = new DocumentBuilder()
      .setTitle("AI Job Application Platform API")
      .setDescription(
        "Multi-user SaaS API for resume intelligence, job matching, and OOXML-preserving tailoring"
      )
      .setVersion("1.0")
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup("api/docs", app, document);
  }

  const server = await app.listen(env.API_PORT);
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  logger.log(`API listening on port ${env.API_PORT} (${env.NODE_ENV})`);
}

bootstrap().catch((err) => {
  console.error(JSON.stringify({ level: "fatal", error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
});
