import { Test } from '@nestjs/testing';
import { ExampleLibModule } from './example-lib.module';

describe('ExampleLibModule', () => {
    it('should compile a dynamic module', async () => {
        const moduleRef = await Test.createTestingModule({
            imports: [ExampleLibModule.forRoot({ isGlobal: true })],
        }).compile();

        expect(moduleRef.get(ExampleLibModule)).toBeDefined();
    });
});
