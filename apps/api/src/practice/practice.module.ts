import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  AssessmentAnalysisAdminController,
  PracticeController,
  TypingAssessmentController,
} from './practice.controller';
import { PracticeService } from './practice.service';
import { AssessmentAnalysisService } from './assessment-analysis.service';
import { ProgressModule } from '../progress/progress.module';

@Module({
  imports: [AuthModule, ProgressModule],
  controllers: [
    PracticeController,
    TypingAssessmentController,
    AssessmentAnalysisAdminController,
  ],
  providers: [PracticeService, AssessmentAnalysisService],
  exports: [PracticeService],
})
export class PracticeModule {}
