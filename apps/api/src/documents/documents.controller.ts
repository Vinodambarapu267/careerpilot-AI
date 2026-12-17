import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { Response } from "express";
import { AuthGuard, AuthenticatedUser, CurrentUser } from "../auth/auth.guard";
import { DocumentsService } from "./documents.service";

@ApiTags("documents")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("documents")
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly docs: DocumentsService) {}

  @Post()
  @ApiConsumes("multipart/form-data")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 15 * 1024 * 1024 },
    })
  )
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Headers("idempotency-key") idempotencyKey?: string
  ) {
    return this.docs.uploadDocument(user.id, file, idempotencyKey);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.docs.listDocuments(user.id);
  }

  @Get(":documentId")
  getOne(@CurrentUser() user: AuthenticatedUser, @Param("documentId") documentId: string) {
    return this.docs.getOwnedDocument(user.id, documentId);
  }

  @Get(":documentId/download")
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param("documentId") documentId: string,
    @Res() res: Response
  ) {
    const { doc, buffer } = await this.docs.downloadDocument(user.id, documentId);
    const safeFilename = doc.filename.replace(/["\r\n\\/]/g, "_");
    res.setHeader("Content-Type", doc.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}"`);
    res.setHeader("X-Content-Checksum-Sha256", doc.checksumSha256);
    res.send(buffer);
  }

  @Post(":documentId/extract")
  extract(@CurrentUser() user: AuthenticatedUser, @Param("documentId") documentId: string) {
    return this.docs.extractDocument(user.id, documentId);
  }

  @Post(":documentId/confirm-extraction")
  confirmExtraction(
    @CurrentUser() user: AuthenticatedUser,
    @Param("documentId") documentId: string,
    @Body() body: any
  ) {
    return this.docs.confirmExtraction(user.id, documentId, body);
  }

  @Post(":documentId/set-primary")
  setPrimary(@CurrentUser() user: AuthenticatedUser, @Param("documentId") documentId: string) {
    return this.docs.setPrimaryDocument(user.id, documentId);
  }

  @Delete(":documentId")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("documentId") documentId: string) {
    return this.docs.deleteDocument(user.id, documentId);
  }
}
