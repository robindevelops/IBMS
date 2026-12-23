import { ProductsController, ProductsService } from "./modules/catalog/products.js";
import { Controller, Get, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { sql } from "drizzle-orm";
import { DatabaseModule, InjectDb, type Db } from "./platform/database/database.module.js";
import { AllExceptionsFilter } from "./platform/http/errors.js";
import { AuthController, AuthGuard, AuthService, Public } from "./platform/iam/auth.js";
import { AuditController, MyAccountController, UsersController, UsersService } from "./platform/iam/users.js";
import { AttachmentsController, AttachmentsService } from "./platform/attachments/attachments.js";
import { BackupsController, BackupsService } from "./platform/backups/backups.js";
import { AuditService, IdempotencyService, NumberingService } from "./platform/platform-services.js";
import { AccountsController, LedgerService } from "./modules/ledger/ledger.js";
import { CustomersController, CustomersService } from "./modules/parties/customers.js";
import { PaymentsController, PaymentsService } from "./modules/payments/payments.js";
import { BillsController, BillsService } from "./modules/sales/bills.js";
import { DashboardService, ReportsController } from "./modules/reports/dashboard.js";
import { FinancialReportController, FinancialReportService } from "./modules/reports/financial.js";
import { DayBookController, DayBookService } from "./modules/daybook/daybook.js";
import { EmployeesController, EmployeesService, EmployeeTransactionsController } from "./modules/employees/employees.js";

@Controller("health")
class HealthController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Public()
  @Get()
  async health() {
    await this.db.execute(sql`select 1`);
    return { status: "ok" };
  }
}

/**
 * One application, one database (modular monolith, architecture §1). Modules are
 * folders with their own services; they share the platform services below.
 */
@Module({
  imports: [DatabaseModule],
  controllers: [HealthController, AuthController, AccountsController, CustomersController, BillsController, PaymentsController, ReportsController, FinancialReportController, ProductsController, DayBookController, EmployeesController, EmployeeTransactionsController, UsersController, MyAccountController, AuditController, AttachmentsController, BackupsController],
  providers: [
    ProductsService,
    AuthService,
    AuditService,
    NumberingService,
    IdempotencyService,
    LedgerService,
    CustomersService,
    PaymentsService,
    BillsService,
    DashboardService,
    FinancialReportService,
    DayBookService,
    EmployeesService,
    UsersService,
    AttachmentsService,
    BackupsService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
