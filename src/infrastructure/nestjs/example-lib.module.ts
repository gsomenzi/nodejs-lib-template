import { DynamicModule, Module } from '@nestjs/common';

export interface ExampleLibModuleOptions {
    isGlobal?: boolean;
}

@Module({})
export class ExampleLibModule {
    static forRoot(options: ExampleLibModuleOptions = {}): DynamicModule {
        return {
            module: ExampleLibModule,
            global: options.isGlobal ?? false,
        };
    }
}
