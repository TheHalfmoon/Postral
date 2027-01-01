import { PrismaRepository } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { AutopostDto } from '@postral/nestjs-libraries/dtos/autopost/autopost.dto';

@Injectable()
export class AutopostRepository {
  constructor(private _autoPost: PrismaRepository<'autoPost'>) {}

  getTotal(orgId: string) {
    return this._autoPost.model.autoPost.count({
      where: {
        organizationId: orgId,
        deletedAt: null,
      },
    });
  }

  getAutoposts(orgId: string) {
    return this._autoPost.model.autoPost.findMany({
      where: {
        organizationId: orgId,
        deletedAt: null,
      },
    });
  }

  deleteAutopost(orgId: string, id: string) {
    return this._autoPost.model.autoPost.update({
      where: {
        id,
        organizationId: orgId,
      },
      data: {
        deletedAt: new Date(),
      },
    });
  }

  getAutopost(id: string) {
    return this._autoPost.model.autoPost.findUnique({
      where: {
        id,
        deletedAt: null,
      },
    });
  }

  updateUrl(id: string, url: string) {
    return this._autoPost.model.autoPost.update({
      where: {
        id,
      },
      data: {
        lastUrl: url,
      },
    });
  }

  changeActive(orgId: string, id: string, active: boolean) {
    return this._autoPost.model.autoPost.update({
      where: {
        id,
        organizationId: orgId,
        deletedAt: null,
      },
      data: {
        active,
      },
    });
  }

  async createAutopost(orgId: string, body: AutopostDto, id?: string) {
    const table = this._autoPost.model.autoPost;
    const values = {
      url: body.url,
      title: body.title,
      integrations: JSON.stringify(body.integrations),
      active: body.active,
      content: body.content,
      generateContent: body.generateContent,
      addPicture: body.addPicture,
      syncLast: body.syncLast,
      onSlot: body.onSlot,
      // An older client omits this field. An update must retain the saved cadence.
      intervalMinutes: body.intervalMinutes,
    };
    if (!id) {
      return table.create({
        data: { ...values, organizationId: orgId, lastUrl: body.lastUrl ?? '' },
      });
    }

    // A foreign or deleted feed must never fall through to creating a new one.
    const saved = await table.updateMany({
      where: { id, organizationId: orgId, deletedAt: null },
      data: { ...values, lastUrl: body.lastUrl ?? undefined },
    });
    if (!saved.count) throw new NotFoundException('Feed not found');
    return table.findUniqueOrThrow({
      where: { id, organizationId: orgId, deletedAt: null },
    });
  }
}
