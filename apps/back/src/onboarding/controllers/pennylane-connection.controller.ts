import { Body, Controller, HttpCode, Post, UseFilters } from '@nestjs/common';
import { CheckConnectionLinkDto } from '../dto/check-connection-link.dto.js';
import { ConnectPennylaneDto } from '../dto/connect-pennylane.dto.js';
import { PennylaneConnectionFilter } from '../filters/pennylane-connection.filter.js';
import { ConnectPennylaneService } from '../services/connect-pennylane.service.js';

/**
 * The API of the connection page of apps/web (decision 034): 204 when done,
 * 400 when the body is not the endpoint's DTO; the refusals the page shows
 * are answered by PennylaneConnectionFilter.
 */
@Controller('pennylane-connection')
@UseFilters(PennylaneConnectionFilter)
export class PennylaneConnectionController {
  constructor(
    private readonly connectPennylaneService: ConnectPennylaneService,
  ) {}

  /** When the page opens: whether its link is still usable. */
  @Post('check')
  @HttpCode(204)
  async check(
    @Body({ schema: CheckConnectionLinkDto }) { code }: CheckConnectionLinkDto,
  ): Promise<void> {
    await this.connectPennylaneService.getConnectionLink(code);
  }

  /** The token pasted on the page, for the link's company. */
  @Post()
  @HttpCode(204)
  connect(
    @Body({ schema: ConnectPennylaneDto }) { code, token }: ConnectPennylaneDto,
  ): Promise<void> {
    return this.connectPennylaneService.connect(code, token);
  }
}
