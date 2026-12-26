import { Module } from '@nestjs/common'
import { PlatformController } from './platform.controller.js'
import { PlatformService } from './platform.service.js'
import { PlatformInterviewsController } from './platform-interviews.controller.js'
import { PlatformInterviewsService } from './platform-interviews.service.js'

@Module({ controllers: [PlatformController, PlatformInterviewsController], providers: [PlatformService, PlatformInterviewsService] })
export class PlatformModule {}
