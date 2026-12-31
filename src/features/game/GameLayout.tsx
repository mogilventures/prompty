import React from "react";

interface GameLayoutProps {
  children: React.ReactNode;
}

const GameLayout: React.FC<GameLayoutProps> = ({ children }) => {
  return (
    <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
      {children}
    </div>
  );
};

export default GameLayout;
