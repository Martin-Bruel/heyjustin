import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CompaniesModule } from '../companies/index.js';
import { PennylaneClient } from './pennylane.client.js';
import { pennylaneConfig } from './pennylane.config.js';
import { PennylaneAccountService } from './services/pennylane-account.service.js';
import { PennylaneInvoicesService } from './services/pennylane-invoices.service.js';
import { PennylaneSuppliersService } from './services/pennylane-suppliers.service.js';
import { PennylaneTransactionsService } from './services/pennylane-transactions.service.js';

/**
 * The Pennylane API v2: technical, knows no ticket. Every call is for a
 * company (`companyId`); the client reads its token from companies
 * (decision 018). This module stores nothing.
 */
@Module({
  imports: [ConfigModule.forFeature(pennylaneConfig), CompaniesModule],
  providers: [
    PennylaneClient,
    PennylaneAccountService,
    PennylaneSuppliersService,
    PennylaneInvoicesService,
    PennylaneTransactionsService,
  ],
  exports: [
    PennylaneAccountService,
    PennylaneSuppliersService,
    PennylaneInvoicesService,
    PennylaneTransactionsService,
  ],
})
export class PennylaneModule {}
