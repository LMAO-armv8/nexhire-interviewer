import { Module } from '@nestjs/common'
import { InterviewsModule } from '../interviews/interviews.module.js'
import { PlatformController } from './platform.controller.js'
import { PlatformService } from './platform.service.js'
import { PlatformInterviewsController } from './platform-interviews.controller.js'
import { PlatformInterviewsService } from './platform-interviews.service.js'

@Module({ imports: [InterviewsModule], controllers: [PlatformController, PlatformInterviewsController], providers: [PlatformService, PlatformInterviewsService] })
export class PlatformModule {}
