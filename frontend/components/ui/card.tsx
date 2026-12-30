import type { HTMLAttributes } from 'react';
export function Card({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) { return <div className={`rounded-lg border bg-card text-card-foreground ${className}`} {...props} />; }
export function CardHeader({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) { return <div className={`flex flex-col space-y-1.5 p-4 sm:p-5 ${className}`} {...props} />; }
export function CardTitle({ className = '', ...props }: HTMLAttributes<HTMLHeadingElement>) { return <h3 className={`text-base font-semibold leading-snug ${className}`} {...props} />; }
export function CardDescription({ className = '', ...props }: HTMLAttributes<HTMLParagraphElement>) { return <p className={`text-sm text-muted-foreground ${className}`} {...props} />; }
export function CardContent({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) { return <div className={`p-4 pt-0 sm:p-5 sm:pt-0 ${className}`} {...props} />; }
