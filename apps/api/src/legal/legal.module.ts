import { Module } from '@nestjs/common';
import { LegalController } from './legal.controller.js';

/** Legal pages (step 15): public identity of Integris Cloud. */
@Module({ controllers: [LegalController] })
export class LegalModule {}
